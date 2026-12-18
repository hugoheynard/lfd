import { Injectable } from "@nestjs/common";

import { TicketsOfCancelledEvent, type CancelledEvent } from "../../../programme/channels/index.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { seatReturnsOf } from "../domain/returned-seats.js";
import { TicketRepository } from "../domain/ports/ticket.repository.js";

/**
 * **Les billets d'une soirée annulée** (`plan-e2.md`, § 7) : ce que le
 * programme demande, tenu par la billetterie. Dans la transaction de
 * l'annulation, l'événement déjà verrouillé en exclusif : chaque billet
 * valide passe annulé par l'écriture conditionnelle, et seuls ceux que cet
 * appel a réellement annulés rendent leur place — un porteur ou l'équipe qui
 * l'aurait annulé juste avant l'a déjà rendue.
 */
@Injectable()
export class CancelledEventTickets extends TicketsOfCancelledEvent {
  constructor(
    private readonly tickets: TicketRepository,
    private readonly stock: SeatStock,
  ) {
    super();
  }

  async cancelAll({ eventId, legalEntityId }: CancelledEvent, at: Date): Promise<void> {
    const valid = (await this.tickets.validOfEvent(eventId, legalEntityId)).filter((ticket) =>
      ticket.cancelWithEvent(at),
    );
    if (valid.length === 0) {
      return;
    }
    const cancelled = await this.tickets.saveCancellations(valid);
    const returned = valid.filter(({ id }) => cancelled.has(id)).map((t) => t.snapshot());
    for (const seats of seatReturnsOf(returned)) {
      await this.stock.giveBack(seats);
    }
    // E2.3 : c'est ici, dans cette transaction, que chaque inscription de la
    // soirée demandera l'e-mail `folie-event.event-cancelled` (clé
    // `fe.event-cancelled:<inscription>`). Rien ne part avant que l'espace
    // d'e-mails de Folie Event existe.
  }
}
