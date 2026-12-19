import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  CancellationPreviewReader,
  type CancellationPreview,
} from "../domain/ports/cancellation-preview.reader.js";
import { refundableTicketsOf } from "./refundable-tickets.js";

/** Des valeurs écrites : elles gardent leur nom. */
const PAID = "paid";
const PAID_UNFULFILLED = "paid_unfulfilled";

/** Quatre comptes sur les tables de la soirée, toujours sous la société de l'événement. */
@Injectable()
export class PrismaCancellationPreviewReader extends CancellationPreviewReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofEvent(eventId: string, legalEntityId: string): Promise<CancellationPreview> {
    const refundable = await this.prisma.folieEventTicket.findMany({
      where: refundableTicketsOf(eventId, legalEntityId),
      select: { purchaseId: true, printPriceCents: true },
    });
    const usedTickets = await this.prisma.folieEventTicket.count({
      where: { eventId, legalEntityId, state: "used", purchase: { is: { state: PAID } } },
    });
    const freeTickets = await this.prisma.folieEventTicket.count({
      where: { eventId, legalEntityId, state: "valid", purchaseId: null },
    });
    const unfulfilledPurchases = await this.prisma.folieEventPurchase.count({
      where: { eventId, legalEntityId, state: PAID_UNFULFILLED },
    });
    return {
      purchases: new Set(refundable.map(({ purchaseId }) => purchaseId)).size,
      amountCents: refundable.reduce((sum, { printPriceCents }) => sum + printPriceCents, 0),
      tickets: refundable.length,
      usedTickets,
      freeTickets,
      unfulfilledPurchases,
    };
  }
}
