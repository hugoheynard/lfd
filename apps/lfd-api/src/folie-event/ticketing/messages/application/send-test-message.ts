import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { StaffContacts } from "../../../../staff/directory/domain/staff-contacts.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { checkedMessageTexts } from "../domain/event-message.js";
import { NoTestAddressError } from "../domain/message-errors.js";
import { MessageSession } from "./message-session.js";
import type { EventMessagePayload } from "./send-event-message.js";

export class SendTestMessageCommand {
  constructor(
    readonly eventId: string,
    readonly payload: EventMessagePayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * **S'envoyer un essai** : le même e-mail, à l'adresse de sa propre fiche et à
 * aucune autre ; un par langue écrite. Le bouton des billets n'y est pas : il
 * ouvrirait ceux de quelqu'un.
 *
 * @sans-journal Rien ne change et personne d'autre ne reçoit rien ; l'e-mail est
 * au suivi du bloc `mail`.
 */
@CommandHandler(SendTestMessageCommand)
export class SendTestMessageHandler implements ICommandHandler<SendTestMessageCommand, void> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly target: MessageSession,
    private readonly contacts: StaffContacts,
    private readonly mails: FolieEventMails,
    private readonly intents: OncePerIntent,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: SendTestMessageCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.message.test",
        subject: intentSubject("folie-event-message-test", command.eventId, command.payload),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.send(command, seal),
    );
  }

  /** @throws {NoTestAddressError} la fiche de la personne n'a pas d'adresse. */
  private async send(command: SendTestMessageCommand, seal: () => Promise<void>): Promise<void> {
    const { eventId, payload, staffUserId, intentKey } = command;
    const { fr, en } = checkedMessageTexts(payload);
    const wall = await this.desk.scopeOf(staffUserId);
    const email = (await this.contacts.contactsOf([staffUserId])).get(staffUserId)?.email ?? "";
    if (email === "") {
      throw new NoTestAddressError();
    }
    await this.uow.run(async () => {
      const open = await this.target.of(eventId, payload.sessionId, wall);
      const occasion = {
        startsAt: open.session.startsAt,
        venueName: open.venueName,
        eventTitle: open.title,
      };
      await this.mails.testMessage(email, occasion, "fr", fr, `fe.message-test:${intentKey}:fr`);
      if (en !== null) {
        await this.mails.testMessage(email, occasion, "en", en, `fe.message-test:${intentKey}:en`);
      }
      await seal();
    });
  }
}
