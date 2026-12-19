import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { OrderRefund } from "../domain/order-refund.js";
import { OrderRefundProjection } from "../domain/ports/order-refund.projection.js";

@Injectable()
export class PrismaOrderRefundProjection extends OrderRefundProjection {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /** Une ligne par commande ; la société ne change jamais, seule la position bouge. */
  async record(refund: OrderRefund): Promise<void> {
    const { purchaseId, legalEntityId, paidCents, refundedCents, updatedAt } = refund.snapshot();
    await this.prisma.folieEventOrderRefund.upsert({
      where: { purchaseId },
      create: { purchaseId, legalEntityId, paidCents, refundedCents, updatedAt },
      update: { paidCents, refundedCents, updatedAt },
    });
  }
}
