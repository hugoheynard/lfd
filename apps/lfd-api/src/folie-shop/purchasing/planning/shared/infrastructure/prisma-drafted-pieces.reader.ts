import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { DraftedPiecesReader } from "../domain/ports/drafted-pieces.reader.js";

@Injectable()
export class PrismaDraftedPiecesReader extends DraftedPiecesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async draftedOf(skus: readonly string[]): Promise<ReadonlyMap<string, number>> {
    const rows = await this.prisma.folieShopPurchaseOrderItem.groupBy({
      by: ["itemRef"],
      where: { itemRef: { in: [...skus] }, line: { order: { status: "draft" } } },
      _sum: { pieces: true },
    });
    return new Map(rows.map(({ itemRef, _sum }) => [itemRef, _sum.pieces ?? 0]));
  }
}
