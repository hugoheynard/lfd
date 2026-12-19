import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PurchaseRefundWishes } from "../domain/ports/purchase-refund-wishes.reader.js";

/** Une requête, le mur dans le `where`. */
@Injectable()
export class PrismaPurchaseRefundWishes extends PurchaseRefundWishes {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async pendingTicketIds(purchaseId: string, legalEntityId: string): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.folieEventRefundWish.findMany({
      where: { purchaseId, legalEntityId, state: "pending" },
      select: { ticketId: true },
    });
    return new Set(rows.map(({ ticketId }) => ticketId));
  }
}
