import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { checkedMessageTexts, EventMessage, type MessageTexts } from "../domain/event-message.js";
import { NobodyToWriteToError } from "../domain/message-errors.js";
import { EventMessageRepository } from "../domain/ports/event-message.repository.js";
import { MessageAudience } from "../domain/ports/message-audience.js";
import { MessageSession } from "./message-session.js";

export interface EventMessagePayload extends MessageTexts {
  readonly sessionId: string;
}

export class SendEventMessageCommand {
  constructor(
    readonly eventId: string,
    readonly payload: EventMessagePayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Le fait d'un message : son objet et à combien d'adresses. Personne n'y est nommé. */
const MESSAGE_SENT = "folie_event_event.message_sent";
const EVENT_SUBJECT = "folie_event_event";

/**
 * **Écrire aux inscrits d'une séance**
 * (`documentation/folie-event/plan-outils-equipe.md`, § 7), une fois par
 * intention : un double clic n'écrit qu'un message. Ce geste n'envoie rien : les
 * e-mails partent par tranches (`DeliverEventMessagesHandler`).
 */
@CommandHandler(SendEventMessageCommand)
export class SendEventMessageHandler implements ICommandHandler<SendEventMessageCommand, string> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly target: MessageSession,
    private readonly messages: EventMessageRepository,
    private readonly audience: MessageAudience,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  execute(command: SendEventMessageCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.message.send",
        subject: intentSubject("folie-event-message", command.eventId, command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.write(command, seal),
    );
  }

  private async write(
    { eventId, payload, staffUserId }: SendEventMessageCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const texts = checkedMessageTexts(payload);
    const wall = await this.desk.scopeOf(staffUserId);
    const id = this.ids.next();
    await this.desk.write(async () => {
      const open = await this.target.of(eventId, payload.sessionId, wall);
      const { addresses } = await this.audience.count(open.session.id, open.legalEntityId);
      if (addresses === 0) {
        throw new NobodyToWriteToError();
      }
      await this.messages.add(
        EventMessage.write({
          id,
          legalEntityId: open.legalEntityId,
          eventId,
          sessionId: open.session.id,
          ...texts,
          sentBy: staffUserId,
          sentAt: this.clock.now(),
        }),
      );
      await seal(id);
      return {
        type: MESSAGE_SENT,
        subjectType: EVENT_SUBJECT,
        subjectId: eventId,
        subjectLabel: open.title.fr,
        legalEntityId: open.legalEntityId,
        details: { messageId: id, subject: texts.fr.subject, addresses },
      };
    });
    return id;
  }
}
