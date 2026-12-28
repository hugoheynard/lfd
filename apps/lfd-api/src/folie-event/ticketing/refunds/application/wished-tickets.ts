import { Injectable } from "@nestjs/common";

import { OpenSessions } from "../../../programme/channels/index.js";
import type { PurchaseSnapshot } from "../../purchase/domain/purchase.js";
import { wasRescheduled } from "../../tickets/domain/ticket-lineage.js";
import type { TicketSnapshot } from "../../tickets/domain/ticket.js";
import { PurchaseTicketsReader } from "../domain/ports/purchase-tickets.reader.js";
import { WholePurchaseRefunds } from "../domain/ports/whole-purchase-refunds.reader.js";
import { isPurchaseClosed, type WishedTicket } from "../domain/refund-wish.js";

/** Un billet tel qu'une demande le juge, et le début de sa séance. */
export interface JudgedTicket {
  /** Le billet entier : sa chaîne de reports et de cessions se suit dessus. */
  readonly row: TicketSnapshot;
  readonly ticket: WishedTicket;
  readonly startsAt: Date;
}

/**
 * **Les billets d'une commande, tels qu'une demande de remboursement les
 * juge** (`plan-e5.md`, § 12.5) — lus dans la transaction de l'appelant, la
 * commande déjà verrouillée : leur état, ceux qu'une décision a rendus, la
 * commande encore remboursable ou non, et le début de chaque séance.
 */
@Injectable()
export class WishedTickets {
  constructor(
    private readonly purchaseTickets: PurchaseTicketsReader,
    private readonly wholeRefunds: WholePurchaseRefunds,
    private readonly sessions: OpenSessions,
  ) {}

  /** Par identifiant de billet. */
  async of(purchase: PurchaseSnapshot): Promise<ReadonlyMap<string, JudgedTicket>> {
    const { tickets, refunded } = await this.purchaseTickets.ofPurchase(
      purchase.id,
      purchase.legalEntityId,
    );
    const closed = isPurchaseClosed(
      purchase.state,
      await this.wholeRefunds.isWholePurchaseRefunded(purchase.id),
    );
    const judged = new Map<string, JudgedTicket>();
    // Une lecture par séance : les billets d'une commande en partagent souvent une.
    const starts = new Map<string, Date | null>();
    const rows = tickets.map((ticket) => ticket.snapshot());
    for (const row of rows) {
      if (!starts.has(row.sessionId)) {
        starts.set(
          row.sessionId,
          (await this.sessions.of(row.sessionId))?.session.startsAt ?? null,
        );
      }
      judged.set(row.id, {
        row,
        ticket: {
          id: row.id,
          purchaseId: row.purchaseId,
          legalEntityId: row.legalEntityId,
          eventId: row.eventId,
          state: row.state,
          refunded: refunded.has(row.id),
          rescheduled: row.cancellationReason === "rescheduled",
          // Un billet donné en remplace un aussi : seul un report ouvre ce droit.
          reissued: wasRescheduled(row.id, rows),
          purchaseClosed: closed,
        },
        // Une séance retirée depuis garde l'heure copiée sur le billet.
        startsAt: starts.get(row.sessionId) ?? row.print.startsAt,
      });
    }
    return judged;
  }
}
