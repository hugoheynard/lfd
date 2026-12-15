import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ValidatedInvoicePieces } from "../domain/ports/validated-invoice-pieces.js";

@Injectable()
export class PrismaValidatedInvoicePieces extends ValidatedInvoicePieces {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async piecesOf(orderItemIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    if (orderItemIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieShopSupplierInvoiceLine.groupBy({
      by: ["orderItemId"],
      where: { orderItemId: { in: [...orderItemIds] }, supplierInvoice: { status: "validated" } },
      _sum: { pieces: true },
    });
    return new Map(rows.map((row) => [row.orderItemId, row._sum.pieces ?? 0]));
  }
}
