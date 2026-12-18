import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import {
  OncePerIntent,
  readIntentString,
  type IntentCodec,
} from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { offerRecipients, type OfferRecipientInput } from "../domain/offer-recipient.js";
import { offerReason } from "../domain/ticket-offer.js";
import { SeatedOffer } from "./seated-offer.js";

export interface OfferTicketsPayload {
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly reason: string;
  readonly note: string;
  readonly recipients: readonly OfferRecipientInput[];
}

export class OfferTicketsCommand {
  constructor(
    readonly eventId: string,
    readonly payload: OfferTicketsPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Les billets émis, dans l'ordre — un ULID ne porte pas de virgule. */
const TICKET_IDS_REPLAY: IntentCodec<readonly string[]> = {
  write: (ticketIds) => ({ ticketIds: ticketIds.join(",") }),
  read: (record, gesture) => readIntentString(record, "ticketIds", gesture).split(","),
};

/** Le fait d'une offre : la soirée, le nombre, le motif, la valeur. Personne n'y est nommé. */
const OFFERED = "folie_event_ticket.offered";
const EVENT_SUBJECT = "folie_event_event";

/**
 * **Offrir des billets** (`plan-e2.md`, § 5.5), à une personne ou à une
 * liste, une fois par intention : le même envoi rejoué rend les mêmes
 * billets. Tout ou rien, la jauge comprise ; la liste se valide avant
 * d'ouvrir la transaction.
 */
@CommandHandler(OfferTicketsCommand)
export class OfferTicketsHandler implements ICommandHandler<
  OfferTicketsCommand,
  readonly string[]
> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly seated: SeatedOffer,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: OfferTicketsCommand): Promise<readonly string[]> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.tickets.offer",
        subject: intentSubject("folie-event-offer", command.eventId, command.payload),
      },
      TICKET_IDS_REPLAY,
      (seal) => this.offer(command, seal),
    );
  }

  private async offer(
    { eventId, payload, staffUserId }: OfferTicketsCommand,
    seal: (ticketIds: readonly string[]) => Promise<void>,
  ): Promise<readonly string[]> {
    const recipients = offerRecipients(payload.recipients);
    const reason = offerReason(payload.reason);
    const scope = await this.desk.scopeOf(staffUserId);
    const { sessionId, ticketTypeId, note } = payload;
    let ticketIds: readonly string[] = [];
    await this.desk.write(async () => {
      const outcome = await this.seated.offer({
        eventId,
        sessionId,
        ticketTypeId,
        reason,
        note,
        recipients,
        scope,
        offeredBy: staffUserId,
        at: this.clock.now(),
      });
      await seal(outcome.ticketIds);
      ticketIds = outcome.ticketIds;
      return {
        type: OFFERED,
        subjectType: EVENT_SUBJECT,
        subjectId: eventId,
        subjectLabel: outcome.eventTitle,
        legalEntityId: outcome.legalEntityId,
        details: { count: outcome.ticketIds.length, reason, valueCents: outcome.valueCents },
      };
    });
    return ticketIds;
  }
}
