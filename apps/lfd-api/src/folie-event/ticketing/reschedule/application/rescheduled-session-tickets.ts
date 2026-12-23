import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import {
  TicketsOfRescheduledSession,
  type RescheduledSession,
} from "../../../programme/channels/index.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { OfferLinkRepository } from "../../invitations/domain/ports/offer-link.repository.js";
import { EventMessageRepository } from "../../messages/domain/ports/event-message.repository.js";
import { rescheduledRefundWindow } from "../../refunds/domain/rescheduled-refund-window.js";
import { ResaleListingRepository } from "../../resale/domain/ports/resale-listing.repository.js";
import { HolderTicketsReader } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { TicketCodes } from "../../tickets/domain/ports/ticket-codes.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { audienceOf } from "../../tickets/domain/ticket-audience.js";
import { isHeldBy } from "../../tickets/domain/ticket-holder.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import { LiveHoldsReader } from "../domain/ports/live-holds.reader.js";
import { SessionSeatMoves } from "../domain/ports/session-seat-moves.js";
import { assertReissuable } from "../domain/reschedule-checks.js";

/** Un billet d'avant et celui qui le remplace. */
interface Reissue {
  readonly before: Ticket;
  readonly after: Ticket;
}

/**
 * **Les billets d'une séance reportée** (`plan-e5.md`, § 6.3) : ce que le
 * programme demande, tenu par la billetterie, dans la transaction du report,
 * l'événement verrouillé en exclusif et la nouvelle séance déjà écrite.
 *
 * Refus d'abord (`assertReissuable`) ; puis chaque billet valide passe annulé
 * (motif `rescheduled`) par l'écriture conditionnelle, et seul un billet que
 * cet appel a réellement annulé a son réémis — un scan qui passe entre la
 * lecture et l'écriture garde son billet entré, sans double. Les places
 * passent d'une séance à l'autre ; chaque détenteur reçoit ses billets neufs. Un
 * billet en vente ne l'est plus : le neuf se remet en vente à la nouvelle date.
 */
@Injectable()
export class RescheduledSessionTickets extends TicketsOfRescheduledSession {
  constructor(
    private readonly tickets: TicketRepository,
    private readonly listings: ResaleListingRepository,
    private readonly holds: LiveHoldsReader,
    private readonly seats: SessionSeatMoves,
    private readonly codes: TicketCodes,
    private readonly ids: IdGenerator,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
    private readonly messages: EventMessageRepository,
    private readonly links: OfferLinkRepository,
  ) {
    super();
  }

  async reissue(session: RescheduledSession): Promise<number> {
    const { eventId, legalEntityId, fromSessionId, to } = session;
    const standing = await this.tickets.standingOfSession(fromSessionId, legalEntityId);
    const valid = standing.filter((ticket) => ticket.isValid);
    assertReissuable(
      {
        liveHolds: await this.holds.countOn(fromSessionId, legalEntityId),
        validTickets: valid.length,
        usedTickets: standing.length - valid.length,
      },
      to.capacity,
    );
    await this.listings.closeAll({ legalEntityId, eventId, sessionId: fromSessionId }, session.at);
    await this.messages.follow(legalEntityId, fromSessionId, to.sessionId);
    await this.links.follow(legalEntityId, fromSessionId, to.sessionId);
    const pairs = this.reissued(valid, session);
    const [first] = pairs;
    const cancelled = await this.tickets.saveCancellations(pairs.map(({ before }) => before));
    const done = pairs.filter(({ before }) => cancelled.has(before.id));
    if (first === undefined || done.length === 0) {
      return 0;
    }
    await this.tickets.issue(done.map(({ after }) => after));
    await this.seats.move({
      legalEntityId,
      eventId,
      fromSessionId,
      toSessionId: to.sessionId,
      count: done.length,
      capacity: to.capacity,
    });
    // L'heure que l'ancien billet imprimait : celle que l'e-mail rappelle.
    await this.tellHolders(done, first.before.snapshot().print.startsAt, session);
    return done.length;
  }

  private reissued(valid: readonly Ticket[], session: RescheduledSession): readonly Reissue[] {
    const { to, venueName, at } = session;
    return valid.flatMap((before) => {
      const after = before.rescheduleTo(
        {
          id: this.ids.next(),
          code: this.codes.next(),
          sessionId: to.sessionId,
          startsAt: to.startsAt,
          venueName,
        },
        at,
      );
      return after === null ? [] : [{ before, after }];
    });
  }

  /**
   * Un e-mail par détenteur : ses billets neufs, et, payés, le dernier jour pour
   * demander. Un autre à qui a payé des billets donnés depuis : c'est lui, et
   * pas leur porteur, qui peut en demander l'argent (`plan-e6.md`, § 5).
   */
  private async tellHolders(
    done: readonly Reissue[],
    previous: Date,
    session: RescheduledSession,
  ): Promise<void> {
    const { lastDay } = rescheduledRefundWindow(session.to.startsAt);
    for (const { holder, tickets } of audienceOf(done.map(({ after }) => after.snapshot()))) {
      const found = await this.holders.of(holder);
      if (found === null) {
        continue;
      }
      const refundUntil = holder.kind === "purchase" ? lastDay : null;
      const own = tickets.filter((ticket) => isHeldBy(ticket, holder));
      const given = tickets.filter((ticket) => !isHeldBy(ticket, holder));
      for (const group of [own, given]) {
        if (group.length > 0) {
          await this.mails.sessionRescheduled(found, group, previous, refundUntil);
        }
      }
    }
  }
}
