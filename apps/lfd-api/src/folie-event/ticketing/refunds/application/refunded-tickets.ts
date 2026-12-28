import { Injectable } from "@nestjs/common";

import { OpenSessions } from "../../../programme/channels/index.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { LiveListings } from "../../resale/application/live-listings.js";
import { SeatStockLocks } from "../../seats/domain/ports/seat-stock-locks.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { HolderTicketsReader } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { seatReturnsOf } from "../../tickets/domain/returned-seats.js";
import { audienceOf } from "../../tickets/domain/ticket-audience.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import { RefundTicketsChangedError } from "../domain/refund-errors.js";

/**
 * **Annuler les billets qu'on rembourse** (`plan-e5.md`, § 6.2), dans la
 * transaction du remboursement, la commande verrouillée. Un billet encore
 * valide passe `cancelled` (motif `refunded`) ; un billet déjà annulé par
 * l'équipe ou avec sa soirée se rend sans être touché.
 *
 * Comme l'annulation par l'équipe (`cancel-ticket-by-team.ts`) : avant la
 * séance, la place revient à la vente et sort de `sold` — `high_water` garde
 * le cliquet, le prix ne redescend pas (question 8) ; le détenteur reçoit
 * l'e-mail « billet annulé », qui dit que le remboursement suit.
 */
@Injectable()
export class RefundedTickets {
  constructor(
    private readonly tickets: TicketRepository,
    private readonly sessions: OpenSessions,
    private readonly stock: SeatStock,
    private readonly stockLocks: SeatStockLocks,
    private readonly listings: LiveListings,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
  ) {}

  /**
   * @param refunded les billets de la décision, chargés de la commande.
   * @throws {TicketAlreadyUsedError} un billet est entré.
   * @throws {RefundTicketsChangedError} un billet a changé pendant le geste : tout est défait.
   */
  async cancel(refunded: readonly Ticket[], at: Date): Promise<void> {
    const cancelled: Ticket[] = [];
    const seatsBack: Ticket[] = [];
    for (const ticket of refunded) {
      const done = ticket.refund(at, await this.startsAtOf(ticket));
      if (done !== null) {
        cancelled.push(ticket);
        if (done.seatReturns) {
          seatsBack.push(ticket);
        }
      }
    }
    await this.save(cancelled, seatsBack, at);
    await this.tellHolders(cancelled);
  }

  /**
   * Les billets d'une commande que l'annulation de sa soirée rembourse
   * (`plan-e5.md`, § 6.4) : un billet valide passe annulé avec sa soirée (motif
   * `event_cancelled`), sa place revient — rien ne s'y vend plus, mais la
   * jauge reste juste —, et le détenteur reçoit l'e-mail de la soirée annulée,
   * une fois (`fe.event-cancelled:<détenteur>`).
   *
   * @throws {RefundTicketsChangedError} un billet a changé pendant le geste : tout est défait.
   */
  async cancelWithEvent(refunded: readonly Ticket[], at: Date): Promise<void> {
    const cancelled = refunded.filter((ticket) => ticket.cancelWithEvent(at));
    await this.save(cancelled, cancelled, at);
    for (const { holder, tickets } of audienceOf(cancelled.map((ticket) => ticket.snapshot()))) {
      const found = await this.holders.of(holder);
      if (found !== null) {
        await this.mails.eventCancelled(found, tickets);
      }
    }
  }

  /**
   * Écrire les annulations, toutes ou aucune, puis rendre les places. L'ordre
   * des verrous est celui d'une revente payée (`plan-e6.md`, § 6.2) : les
   * annonces, la jauge, puis les billets.
   */
  private async save(
    cancelled: readonly Ticket[],
    seatsBack: readonly Ticket[],
    at: Date,
  ): Promise<void> {
    const returned = seatReturnsOf(seatsBack.map((ticket) => ticket.snapshot()));
    await this.listings.close(
      cancelled.map(({ id }) => id),
      at,
    );
    await this.stockLocks.lock(returned);
    const written = await this.tickets.saveCancellations(cancelled);
    if (cancelled.some(({ id }) => !written.has(id))) {
      throw new RefundTicketsChangedError();
    }
    for (const seats of returned) {
      await this.stock.giveBack(seats);
    }
  }

  /** Une séance retirée depuis garde l'heure copiée sur le billet. */
  private async startsAtOf(ticket: Ticket): Promise<Date> {
    const snapshot = ticket.snapshot();
    const open = await this.sessions.of(snapshot.sessionId);
    return open?.session.startsAt ?? snapshot.print.startsAt;
  }

  /** Un e-mail par billet, à son détenteur, et à qui l'a payé s'il l'a donné depuis. */
  private async tellHolders(cancelled: readonly Ticket[]): Promise<void> {
    for (const { holder, tickets } of audienceOf(cancelled.map((ticket) => ticket.snapshot()))) {
      const found = await this.holders.of(holder);
      if (found === null) {
        continue;
      }
      for (const ticket of tickets) {
        await this.mails.ticketCancelled(found, ticket, "team");
      }
    }
  }
}
