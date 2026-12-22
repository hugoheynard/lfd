import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { RefundsDueReader, type RefundDue } from "../domain/ports/refunds-due.reader.js";
import type { PurchaseTicketTally } from "../domain/purchase.js";
import { purchaseSnapshotOf } from "./purchase.mapper.js";

/** Les billets annulés qui laissent de l'argent encaissé : par l'équipe, ou avec la soirée. */
const REFUNDABLE_CANCELLATIONS = ["cancelled_by_team", "event_cancelled"];

/** Un billet annulé dont l'argent reste encaissé : aucune décision ne l'a encore rendu. */
const MONEY_STILL_KEPT = {
  cancellationReason: { in: REFUNDABLE_CANCELLATIONS },
  refundLine: { is: null },
};

/**
 * Une requête par lecture, le mur dans le `where` : les commandes de
 * l'événement payées sans place, et celles qui ont un billet annulé — tant
 * qu'aucune décision de remboursement ne les a rendus (`plan-e5.md`, § 6.2).
 */
@Injectable()
export class PrismaRefundsDueReader extends RefundsDueReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofEvent(eventId: string, legalEntityId: string): Promise<readonly RefundDue[]> {
    const rows = await this.prisma.folieEventPurchase.findMany({
      where: {
        eventId,
        legalEntityId,
        OR: [
          { state: "paid_unfulfilled", refundDecisions: { none: {} } },
          { state: "paid", tickets: { some: MONEY_STILL_KEPT } },
        ],
      },
      include: {
        tickets: { where: MONEY_STILL_KEPT, select: { printPriceCents: true } },
      },
      orderBy: [{ paidAt: "asc" }, { id: "asc" }],
    });
    return rows.flatMap(({ tickets, ...row }) => {
      const purchase = purchaseSnapshotOf(row);
      if (purchase.paidAt === null) {
        return [];
      }
      return [
        {
          purchaseId: purchase.id,
          name: purchase.name,
          email: purchase.email,
          totalCents: purchase.totalCents,
          cardAccount: purchase.cardAccount,
          state: purchase.state,
          paidAt: purchase.paidAt,
          reason: purchase.state === "paid_unfulfilled" ? "unfulfilled" : "tickets_cancelled",
          cancelledTickets: tickets.length,
          dueCents:
            purchase.state === "paid_unfulfilled"
              ? purchase.totalCents
              : tickets.reduce((total, { printPriceCents }) => total + printPriceCents, 0),
          overbooked: purchase.overbooked,
        },
      ];
    });
  }

  async ticketsOf(purchaseId: string, legalEntityId: string): Promise<PurchaseTicketTally> {
    const mine = { purchaseId, legalEntityId };
    const tickets = this.prisma.folieEventTicket;
    return {
      cancelled: await tickets.count({ where: { ...mine, ...MONEY_STILL_KEPT } }),
      valid: await tickets.count({ where: { ...mine, state: "valid" } }),
    };
  }
}
