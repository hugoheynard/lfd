import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SupportHandledEvent } from "../../domain/events/support-handled.event.js";
import { SupportRequestNotFoundError } from "../../domain/errors/support-errors.js";
import { SupportRequestRepository } from "../../domain/ports/support-request.repository.js";
import { HandleSupportRequestCommand } from "./handle-support-request.command.js";
import { AccountJournalNames } from "../services/account-journal-names.service.js";

/**
 * Clôt une demande de contact. C'est **le geste qui manquait** : `handled_at`
 * n'était écrit nulle part, donc la file ne se purgeait jamais et le client
 * restait verrouillé par `OpenSupportRequestExistsError`.
 *
 * `@sans-journal` le fait existe déjà, et il n'a qu'un seul auteur :
 * `support.handled`, écrit par son abonné de la croissance. Le fait part dans
 * la boîte d'envoi, dans la transaction qui clôt la demande : un redémarrage
 * ne perd pas la clôture, et le délai de traitement reste calculable.
 */
@CommandHandler(HandleSupportRequestCommand)
export class HandleSupportRequestHandler implements ICommandHandler<
  HandleSupportRequestCommand,
  void
> {
  constructor(
    private readonly support: SupportRequestRepository,
    private readonly durable: DurablePublisher,
    private readonly clock: Clock,
    private readonly names: AccountJournalNames,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: HandleSupportRequestCommand): Promise<void> {
    const handledAt = this.clock.now();
    await this.uow.run(async () => {
      const handled = await this.support.markHandled(command.supportRequestId, handledAt);
      if (handled === null) {
        throw new SupportRequestNotFoundError(command.supportRequestId);
      }
      // Rejouer le geste ne change rien : le traitement ne repart pas au journal.
      if (!handled.newlyHandled) {
        return;
      }
      await this.durable.publish(
        new SupportHandledEvent(
          command.supportRequestId,
          handled.companyId,
          handled.requestedByUserId,
          await this.names.supportSubject(handled.companyId, handled.requestedByUserId),
          handledAt,
        ).durableFact(),
      );
    });
  }
}
