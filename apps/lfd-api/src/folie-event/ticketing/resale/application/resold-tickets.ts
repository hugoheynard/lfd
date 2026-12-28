import { Injectable } from "@nestjs/common";

import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import { SeatStockLocks } from "../../seats/domain/ports/seat-stock-locks.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { seatReturnsOfHolds } from "../../selection/domain/released-seats.js";
import { isResale, type SeatHold } from "../../selection/domain/seat-hold.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { seatReturnsOf } from "../../tickets/domain/returned-seats.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import { ResaleListingRepository } from "../domain/ports/resale-listing.repository.js";
import type { ResaleListing } from "../domain/resale-listing.js";
import { ResaleSoldFacts } from "./resale-sold-fact.js";

/** Une annonce payée, son ancien billet, et le prix de la garde. */
interface ResoldTicket {
  readonly listing: ResaleListing;
  readonly ticket: Ticket;
  readonly soldCents: number;
}

/** Un ancien billet a changé entre le jugement et l'écriture : l'encaissement se rejoue. */
export class ResoldTicketChangedError extends TechnicalError {
  constructor() {
    super(
      "folie_event.resale.ticket_changed",
      "Un billet revendu a changé pendant l'encaissement : rien n'est écrit, le paiement se rejoue.",
    );
  }
}

/**
 * **Les anciens billets d'une commande qui achète des reventes** (`plan-e6.md`,
 * § 6.4), dans la transaction de l'encaissement, en trois temps pour tenir
 * l'ordre des verrous : `judge` avant toute écriture, `leave` sur la jauge avant
 * le rang de l'échelle, `cancel` après les gardes. Une commande sans revente ne
 * prend aucun verrou de plus.
 */
@Injectable()
export class ResoldTickets {
  constructor(
    private readonly listings: ResaleListingRepository,
    private readonly tickets: TicketRepository,
    private readonly stock: SeatStock,
    private readonly stockLocks: SeatStockLocks,
    private readonly facts: ResaleSoldFacts,
  ) {}

  /**
   * Les annonces de ces gardes, verrouillées, avec leurs billets encore valides.
   *
   * @returns `null` : une annonce ou un billet n'est plus à vendre. Toute la commande est refusée.
   */
  async judge(holds: readonly SeatHold[]): Promise<readonly ResoldTicket[] | null> {
    const resales = holds.filter(isResale);
    if (resales.length === 0) {
      return [];
    }
    const listings = await this.listings.loadForUpdate(
      resales.flatMap(({ resaleListingId }) => resaleListingId ?? []),
    );
    const sold: ResoldTicket[] = [];
    for (const { resaleListingId, unitPriceCents } of resales) {
      const listing = listings.find(({ id }) => id === resaleListingId);
      const ticket = listing?.isListed === true ? await this.tickets.load(listing.ticketId) : null;
      if (listing === undefined || ticket?.isValid !== true) {
        return null;
      }
      sold.push({ listing, ticket, soldCents: unitPriceCents });
    }
    return sold;
  }

  /**
   * Les anciens billets rendent leur place payée : les gardes en ont pris une.
   * Toute la jauge de la commande se verrouille d'abord, dans l'ordre, pour que
   * le rang des autres places ne se prenne pas à contresens.
   */
  async leave(
    sold: readonly ResoldTicket[],
    legalEntityId: string,
    holds: readonly SeatHold[],
  ): Promise<void> {
    if (sold.length === 0) {
      return;
    }
    await this.stockLocks.lock(seatReturnsOfHolds(legalEntityId, holds));
    for (const seats of seatReturnsOf(sold.map(({ ticket }) => ticket.snapshot()))) {
      await this.stock.giveBack(seats);
    }
  }

  /**
   * Les anciens billets n'entrent plus, ce qui est dû à chaque vendeur se fige, et
   * le fait qui le remboursera part avec la vente.
   *
   * @throws {ResoldTicketChangedError} un billet est entré ou annulé entre-temps : tout est défait.
   */
  async cancel(sold: readonly ResoldTicket[], purchaseId: string, at: Date): Promise<void> {
    if (sold.length === 0) {
      return;
    }
    for (const { ticket } of sold) {
      ticket.resell(at);
    }
    const written = await this.tickets.saveCancellations(sold.map(({ ticket }) => ticket));
    if (written.size !== sold.length) {
      throw new ResoldTicketChangedError();
    }
    for (const { listing, soldCents } of sold) {
      listing.sell(soldCents, purchaseId, at);
      await this.listings.save(listing);
      await this.facts.announce(listing.id);
    }
  }
}
