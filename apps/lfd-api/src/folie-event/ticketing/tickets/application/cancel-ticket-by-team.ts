import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { OpenSessions } from "../../../programme/channels/index.js";
import { PurchaseLocks } from "../../purchase/application/purchase-locks.js";
import { LiveListings } from "../../resale/application/live-listings.js";
import { SeatStockLocks } from "../../seats/domain/ports/seat-stock-locks.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { SeatReturn } from "../../seats/domain/seat-claim.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { GuestDesk, type GuestFact } from "../../shared/application/guest-desk.js";
import { HolderTicketsReader } from "../domain/ports/holder-tickets.reader.js";
import { TicketRepository } from "../domain/ports/ticket.repository.js";
import { audienceOf } from "../domain/ticket-audience.js";
import { TeamTicketNotFoundError } from "../domain/ticket-errors.js";
import type { TeamCancellation, Ticket } from "../domain/ticket.js";

export class CancelTicketByTeamCommand {
  constructor(
    readonly ticketId: string,
    /** Le motif, écrit par l'équipe. */
    readonly reason: string,
    readonly staffUserId: string,
  ) {}
}

const CANCELLED = "folie_event_ticket.cancelled";
const TICKET_SUBJECT = "folie_event_ticket";

/**
 * **L'équipe annule un billet** (`plan-e2.md`, § 8.2), avec un motif. Permis
 * même la séance commencée ; la place ne revient alors pas à la vente
 * (§ 5.1). Refait, le geste ne fait rien.
 *
 * L'ordre des verrous est celui d'une revente payée (`plan-e6.md`, § 6.2) :
 * l'événement en partage, la commande, l'annonce, la jauge, puis le billet. Seule la ligne
 * que cet appel a réellement annulée rend sa place. Son détenteur en est
 * averti dans la même transaction (`folie-event.ticket-cancelled`,
 * `fe.cancelled:<billet>`) ; payé, l'e-mail dit que le remboursement suit.
 */
@CommandHandler(CancelTicketByTeamCommand)
export class CancelTicketByTeamHandler implements ICommandHandler<CancelTicketByTeamCommand, void> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly tickets: TicketRepository,
    private readonly sessions: OpenSessions,
    private readonly purchases: PurchaseLocks,
    private readonly listings: LiveListings,
    private readonly stock: SeatStock,
    private readonly stockLocks: SeatStockLocks,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TeamTicketNotFoundError} le billet n'existe pas, ou est hors du mur.
   * @throws {InvalidTicketError} un motif vide ou trop long.
   * @throws {TicketAlreadyUsedError} le billet est entré.
   */
  async execute({ ticketId, reason, staffUserId }: CancelTicketByTeamCommand): Promise<void> {
    const scope = await this.desk.scopeOf(staffUserId);
    const at = this.clock.now();
    await this.desk.write(async () => {
      const ticket = await this.tickets.loadWithin(ticketId, scope.legalEntityIds);
      if (ticket === null) {
        throw new TeamTicketNotFoundError();
      }
      if (ticket.purchaseId !== null) {
        await this.purchases.lock(ticket.purchaseId);
      }
      const open = await this.sessions.of(ticket.sessionId);
      // Une séance retirée depuis garde l'heure copiée sur le billet.
      const startsAt = open?.session.startsAt ?? ticket.snapshot().print.startsAt;
      const done = ticket.cancelByTeam(at, reason, startsAt);
      if (done === null) {
        return null;
      }
      const seat = done.seatReturns ? seatOf(ticket) : null;
      await this.listings.close([ticketId], at);
      await this.stockLocks.lock(seat === null ? [] : [seat]);
      if (!(await this.tickets.saveCancellation(ticket))) {
        // Un autre geste l'a passé avant nous : entré à la porte, il le dit.
        (await this.tickets.loadWithin(ticketId, scope.legalEntityIds))?.refuseIfUsed();
        return null;
      }
      if (seat !== null) {
        await this.stock.giveBack(seat);
      }
      await this.tellHolders(ticket);
      return factOf(ticket, done);
    });
  }

  private async tellHolders(ticket: Ticket): Promise<void> {
    const snapshot = ticket.snapshot();
    for (const { holder } of audienceOf([snapshot])) {
      const found = await this.holders.of(holder);
      if (found !== null) {
        await this.mails.ticketCancelled(found, snapshot, "team");
      }
    }
  }
}

/** Une place payée sort aussi du rang de l'échelle ; sa commande entre dans « À rembourser ». */
function seatOf(ticket: Ticket): SeatReturn {
  const { legalEntityId, sessionId, ticketTypeId, purchaseId } = ticket.snapshot();
  const line =
    purchaseId === null ? { ticketTypeId, count: 1 } : { ticketTypeId, count: 1, paid: 1 };
  return SeatReturn.of({ legalEntityId, sessionId, lines: [line] });
}

/** Le billet par son code et le titre de sa soirée ; jamais qui le tenait. */
function factOf(ticket: Ticket, { note, seatReturns }: TeamCancellation): GuestFact {
  const { id, code, legalEntityId, eventId, print } = ticket.snapshot();
  return {
    type: CANCELLED,
    subjectType: TICKET_SUBJECT,
    subjectId: id,
    subjectLabel: print.eventTitle.fr,
    legalEntityId,
    details: { eventId, code, reason: note, seatReturned: seatReturns },
  };
}
