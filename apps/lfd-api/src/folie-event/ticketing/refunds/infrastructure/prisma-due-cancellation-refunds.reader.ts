import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  DueCancellationRefundsReader,
  type DueCancellationRefund,
} from "../domain/ports/due-cancellation-refunds.reader.js";
import { refundableTicketsOf } from "./refundable-tickets.js";

/**
 * Une annulation après l'autre, dans l'ordre de leur décision : les commandes
 * payées de la soirée qui ont encore un billet à rendre et aucune décision
 * pour cette annulation, sauf celles que l'exécuteur a mises de côté après
 * trop d'échecs. Les annulations se comptent sur les doigts ; les
 * commandes, elles, se lisent par tranches.
 */
@Injectable()
export class PrismaDueCancellationRefundsReader extends DueCancellationRefundsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async next(limit: number): Promise<readonly DueCancellationRefund[]> {
    const cancellations = await this.prisma.folieEventCancellation.findMany({
      orderBy: [{ decidedAt: "asc" }, { id: "asc" }],
    });
    const due: DueCancellationRefund[] = [];
    for (const { id, eventId, legalEntityId, decidedBy, decidedAt } of cancellations) {
      if (due.length >= limit) {
        break;
      }
      const purchases = await this.prisma.folieEventPurchase.findMany({
        where: {
          eventId,
          legalEntityId,
          refundDecisions: { none: { eventCancellationId: id } },
          cancellationFailures: { none: { eventCancellationId: id, setAsideAt: { not: null } } },
          tickets: { some: refundableTicketsOf(eventId, legalEntityId) },
        },
        select: { id: true },
        orderBy: { id: "asc" },
        take: limit - due.length,
      });
      if (purchases.length === 0) {
        continue;
      }
      const last = await this.prisma.folieEventRefundDecision.aggregate({
        where: { eventCancellationId: id, legalEntityId },
        _max: { decidedAt: true },
      });
      const progressedAt = last._max.decidedAt ?? decidedAt;
      due.push(
        ...purchases.map(({ id: purchaseId }) => ({
          eventCancellationId: id,
          purchaseId,
          eventId,
          legalEntityId,
          decidedBy,
          progressedAt,
        })),
      );
    }
    return due;
  }
}
