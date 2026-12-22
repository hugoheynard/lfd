import { Injectable } from "@nestjs/common";

import type { CancelledEvent } from "../../../programme/channels/index.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { HolderTicketsReader } from "../domain/ports/holder-tickets.reader.js";
import { holderOfTicket } from "../domain/ticket-holder.js";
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
 * (`fe.event-cancelled:<détenteur>`), demandé dans la même transaction.
 */
@Injectable()
export class CancelledEventTickets {
  constructor(
    private readonly tickets: TicketRepository,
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

  /** Un e-mail par détenteur, dans l'ordre de ses billets. */
  private async tellHolders(cancelled: readonly TicketSnapshot[]): Promise<void> {
    const byHolder = new Map<string, TicketSnapshot[]>();
    for (const ticket of cancelled) {
      const { kind, id } = holderOfTicket(ticket);
      const key = `${kind}:${id}`;
      byHolder.set(key, [...(byHolder.get(key) ?? []), ticket]);
    }
    for (const tickets of byHolder.values()) {
      const [first] = tickets;
      const found = first === undefined ? null : await this.holders.of(holderOfTicket(first));
      if (found !== null) {
        await this.mails.eventCancelled(found, tickets);
      }
    }
  }
}
