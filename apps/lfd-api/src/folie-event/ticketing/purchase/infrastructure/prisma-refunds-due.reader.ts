import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { RefundsDueReader, type RefundDue } from "../domain/ports/refunds-due.reader.js";
import { purchaseSnapshotOf } from "./purchase.mapper.js";

/** Les billets annulés qui laissent de l'argent encaissé : par l'équipe, ou avec la soirée. */
const REFUNDABLE_CANCELLATIONS = ["cancelled_by_team", "event_cancelled"];

/**
 * Une requête par lecture, le mur dans le `where` : les commandes de
 * l'événement payées sans place, et celles qui ont un billet annulé.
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
          { state: "paid_unfulfilled" },
          {
            state: "paid",
            tickets: { some: { cancellationReason: { in: REFUNDABLE_CANCELLATIONS } } },
          },
        ],
      },
      include: {
        _count: {
          select: { tickets: { where: { cancellationReason: { in: REFUNDABLE_CANCELLATIONS } } } },
        },
      },
      orderBy: [{ paidAt: "asc" }, { id: "asc" }],
    });
    return rows.flatMap(({ _count, ...row }) => {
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
          cancelledTickets: _count.tickets,
          overbooked: purchase.overbooked,
        },
      ];
    });
  }

  cancelledTicketsOf(purchaseId: string, legalEntityId: string): Promise<number> {
    return this.prisma.folieEventTicket.count({
      where: { purchaseId, legalEntityId, cancellationReason: { in: REFUNDABLE_CANCELLATIONS } },
    });
  }
}
