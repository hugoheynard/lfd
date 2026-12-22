import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  RefundTrackingReader,
  type RefundTracking,
} from "../domain/ports/refund-tracking.reader.js";
import { refundableTicketsOf } from "./refundable-tickets.js";

/** La décision de la soirée, ses décisions par commande, et ce que `payment` a rendu sur elles. */
@Injectable()
export class PrismaRefundTrackingReader extends RefundTrackingReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofEvent(eventId: string, legalEntityId: string): Promise<RefundTracking | null> {
    const cancellation = await this.prisma.folieEventCancellation.findFirst({
      where: { eventId, legalEntityId },
    });
    if (cancellation === null) {
      return null;
    }
    const decisions = await this.prisma.folieEventRefundDecision.findMany({
      where: { eventCancellationId: cancellation.id, legalEntityId },
      select: {
        decidedAt: true,
        lines: { select: { amountCents: true } },
        purchase: { select: { refund: { select: { refundedCents: true } } } },
      },
    });
    const remainingPurchases = await this.prisma.folieEventPurchase.count({
      where: {
        eventId,
        legalEntityId,
        refundDecisions: { none: { eventCancellationId: cancellation.id } },
        tickets: { some: refundableTicketsOf(eventId, legalEntityId) },
      },
    });
    const setAside = await this.prisma.folieEventCancellationRefundFailure.findMany({
      where: { eventCancellationId: cancellation.id, legalEntityId, setAsideAt: { not: null } },
      include: { purchase: { select: { name: true } } },
      orderBy: [{ setAsideAt: "asc" }, { purchaseId: "asc" }],
    });
    const { id, decidedBy, decidedAt, announcedPurchases, announcedCents } = cancellation;
    return {
      cancellation: { id, decidedBy, decidedAt, announcedPurchases, announcedCents },
      treatedPurchases: decisions.length,
      decidedCents: sum(decisions.flatMap(({ lines }) => lines.map((l) => l.amountCents))),
      refundedCents: sum(decisions.map(({ purchase }) => purchase.refund?.refundedCents ?? 0)),
      remainingPurchases,
      lastProgressAt: latest(decisions.map((d) => d.decidedAt)),
      setAside: setAside.flatMap(({ purchaseId, purchase, failures, lastError, setAsideAt }) =>
        setAsideAt === null
          ? []
          : [{ purchaseId, buyerName: purchase.name, failures, lastError, setAsideAt }],
      ),
    };
  }
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function latest(dates: readonly Date[]): Date | null {
  return dates.reduce<Date | null>((last, at) => (last === null || at > last ? at : last), null);
}
