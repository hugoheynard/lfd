import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  ReceiptValuesReader,
  type OffOrderValue,
  type ReceiptValues,
} from "../domain/ports/receipt-values.reader.js";
import { RECEIPT_SOURCE_TYPE } from "../domain/services/receipt-posting.js";

/**
 * Adaptateur Prisma de la valeur d'une réception. Celle du hors commande se
 * lit au registre : c'est l'écriture au stock qui l'a calculée, au coût moyen
 * du moment.
 */
@Injectable()
export class PrismaReceiptValuesReader extends ReceiptValuesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async valuesOf(receiptId: string): Promise<ReceiptValues | null> {
    const receipt = await this.prisma.folieShopStockReceipt.findUnique({
      where: { id: receiptId },
      select: {
        unallocatedMillicents: true,
        lines: { select: { value: true } },
        counts: { where: { offOrder: true }, select: { itemRef: true } },
      },
    });
    if (receipt === null || receipt.unallocatedMillicents === null) {
      return null;
    }
    return {
      lines: receipt.lines.flatMap((line) => (line.value === null ? [] : [line.value])),
      offOrder: await this.offOrder(
        receiptId,
        receipt.counts.map((count) => count.itemRef),
      ),
      unallocatedMillicents: receipt.unallocatedMillicents,
    };
  }

  private async offOrder(
    receiptId: string,
    skus: readonly string[],
  ): Promise<readonly OffOrderValue[]> {
    if (skus.length === 0) {
      return [];
    }
    const entered = await this.prisma.folieShopStockMovement.groupBy({
      by: ["itemRef"],
      where: { sourceType: RECEIPT_SOURCE_TYPE, sourceId: receiptId, itemRef: { in: [...skus] } },
      _sum: { delta: true, valueMillicents: true },
      orderBy: { itemRef: "asc" },
    });
    return entered.map(({ itemRef, _sum }) => ({
      sku: itemRef,
      pieces: _sum.delta ?? 0,
      valueMillicents: _sum.valueMillicents ?? 0n,
    }));
  }
}
