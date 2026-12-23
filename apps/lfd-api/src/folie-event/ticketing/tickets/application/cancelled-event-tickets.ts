import { Injectable } from "@nestjs/common";

import type { CancelledEvent } from "../../../programme/channels/index.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { ResaleListingRepository } from "../../resale/domain/ports/resale-listing.repository.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { HolderTicketsReader } from "../domain/ports/holder-tickets.reader.js";
import { audienceOf } from "../domain/ticket-audience.js";
import type { Ticket, TicketSnapshot } from "../domain/ticket.js";
import { seatReturnsOf } from "../domain/returned-seats.js";
import { TicketRepository } from "../domain/ports/ticket.repository.js";

/**
 * **Les billets d'une soirée annulée** (`plan-e2.md`, § 7), pour les deux
 * annulations, la simple et celle qui rembourse. Dans la transaction de
 * l'annulation, l'événement déjà verrouillé en exclusif : chaque billet
 * valide passe annulé par l'écriture conditionnelle, et seuls ceux que cet
 * appel a réellement annulés rendent leur place — un porteur ou l'équipe qui
 * l'aurait annulé juste avant l'a déjà rendue. Chaque détenteur dont un
 * billet vient d'être annulé reçoit `folie-event.event-cancelled`
 * (`fe.event-cancelled:<détenteur>`), demandé dans la même transaction. Plus
 * aucun billet de la soirée n'est en vente, payé compris.
 */
@Injectable()
export class CancelledEventTickets {
  constructor(
    private readonly tickets: TicketRepository,
    private readonly listings: ResaleListingRepository,
    private readonly stock: SeatStock,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
  ) {}

  /** Tous les billets valides : la soirée ne porte pas d'argent (`UnpaidEventTickets`). */
  async cancelAll(event: CancelledEvent, at: Date): Promise<void> {
    await this.cancelWhere(event, at, () => true);
  }

  /**
   * Les billets gratuits et offerts seulement (`plan-e5.md`, § 6.4) : ceux d'une
   * commande restent valides, l'exécuteur de l'annulation les rembourse.
   */
  async cancelUnpaid(event: CancelledEvent, at: Date): Promise<void> {
    await this.cancelWhere(event, at, (ticket) => ticket.purchaseId === null);
  }

  private async cancelWhere(
    { eventId, legalEntityId }: CancelledEvent,
    at: Date,
    concerned: (ticket: Ticket) => boolean,
  ): Promise<void> {
    await this.listings.closeAll({ legalEntityId, eventId, sessionId: null }, at);
    const valid = (await this.tickets.validOfEvent(eventId, legalEntityId)).filter(
      (ticket) => concerned(ticket) && ticket.cancelWithEvent(at),
    );
    if (valid.length === 0) {
      return;
    }
    const cancelled = await this.tickets.saveCancellations(valid);
    const returned = valid.filter(({ id }) => cancelled.has(id)).map((t) => t.snapshot());
    for (const seats of seatReturnsOf(returned)) {
      await this.stock.giveBack(seats);
    }
    await this.tellHolders(returned);
  }

  /** Un e-mail par détenteur, et à qui a payé un billet donné depuis. */
  private async tellHolders(cancelled: readonly TicketSnapshot[]): Promise<void> {
    for (const { holder, tickets } of audienceOf(cancelled)) {
      const found = await this.holders.of(holder);
      if (found !== null) {
        await this.mails.eventCancelled(found, tickets);
      }
    }
  }
}
