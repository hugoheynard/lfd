import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { EventMessageRepository } from "../domain/ports/event-message.repository.js";
import { MessageAudience } from "../domain/ports/message-audience.js";
import { MESSAGES_PER_PASS } from "../domain/delivery-pace.js";

/** Un e-mail demandé, c'est trois écritures : dix tiennent loin des cinq secondes d'une transaction. */
const PER_TRANSACTION = 10;

export class DeliverEventMessagesCommand {}

export interface EventMessageDeliveryReport {
  /** Combien d'e-mails ce passage a demandés. */
  readonly requested: number;
}

/**
 * **Envoyer les messages aux inscrits, par tranches** — appelé par le cron. Le
 * plus ancien d'abord, cent e-mails par passage au plus, tous messages
 * confondus : au-delà, la rafale dépasserait la cadence du service d'envoi, et
 * les e-mails de billets attendraient derrière. Un passage interrompu reprend où
 * il en était : chaque adresse servie est écrite avec son e-mail.
 *
 * @sans-journal L'envoi mène au bout un geste déjà inscrit (`message_sent`).
 */
@CommandHandler(DeliverEventMessagesCommand)
export class DeliverEventMessagesHandler implements ICommandHandler<
  DeliverEventMessagesCommand,
  EventMessageDeliveryReport
> {
  constructor(
    private readonly messages: EventMessageRepository,
    private readonly audience: MessageAudience,
    private readonly mails: FolieEventMails,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(_command: DeliverEventMessagesCommand): Promise<EventMessageDeliveryReport> {
    let requested = 0;
    while (requested < MESSAGES_PER_PASS) {
      const served = await this.slice(Math.min(PER_TRANSACTION, MESSAGES_PER_PASS - requested));
      if (served === null) {
        break;
      }
      requested += served;
    }
    return { requested };
  }

  /** `null` : plus aucun message à envoyer. Zéro : celui-ci vient de finir. */
  private slice(limit: number): Promise<number | null> {
    return this.uow.run(async () => {
      const message = await this.messages.nextToDeliver();
      if (message === null) {
        return null;
      }
      const at = this.clock.now();
      const recipients = await this.audience.next(message.snapshot(), limit);
      if (recipients.length === 0) {
        message.finish(at);
        await this.messages.saveFinish(message);
        return 0;
      }
      const { id } = message.snapshot();
      for (const { email, language, ticket, addressPrint } of recipients) {
        await this.mails.teamMessage(
          email,
          ticket,
          message.textFor(language),
          `fe.message:${id}:${addressPrint}`,
        );
      }
      await this.audience.markServed(id, recipients, at);
      return recipients.length;
    });
  }
}
