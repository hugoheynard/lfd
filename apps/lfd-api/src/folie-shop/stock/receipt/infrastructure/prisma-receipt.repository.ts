import { Injectable } from "@nestjs/common";

import { violatedConstraint } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { ReceiptCount, ReceiptLine } from "../domain/entities/receipt-state.js";
import { Receipt } from "../domain/entities/receipt.js";
import type { ValuedReceipt } from "../domain/entities/valued-receipt.js";
import { ReceiptAlreadyOpenError } from "../domain/errors/receipt-errors.js";
import { ReceiptRepository } from "../domain/ports/receipt.repository.js";
import type { ExchangeRateSnapshot } from "../domain/value-objects/exchange-rate.js";
import { RECEIPT_PARTS, toSnapshot } from "./stock-receipt.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture de la réception. `load` verrouille sa
 * ligne (`FOR UPDATE`) jusqu'au `COMMIT` du geste. `save` écrit ses parts
 * d'abord et son état en dernier : validée, la base refuserait ses parts.
 */
@Injectable()
export class PrismaReceiptRepository extends ReceiptRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<Receipt | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."stock_receipt" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopStockReceipt.findUnique({
      where: { id },
      include: RECEIPT_PARTS,
    });
    return row === null ? null : Receipt.rehydrate(toSnapshot(row));
  }

  async save(receipt: Receipt): Promise<void> {
    const { id, lines, counts, rates, binId, status, validatedAt, ...identity } =
      receipt.toPersistence();
    const { countedCartons: _cartons, setAside: _setAside, ...opened } = identity;
    await this.create({ id, binId, ...opened });
    await this.saveLines(id, lines);
    await this.saveCounts(id, counts);
    await this.saveRates(id, rates);
    await this.saveScans(receipt);
    const { valued } = receipt;
    if (valued !== null) {
      await this.saveValues(lines, valued);
    }
    await this.prisma.folieShopStockReceipt.update({
      where: { id },
      data: {
        binId,
        status,
        validatedAt,
        unallocatedMillicents: valued?.unallocatedMillicents ?? null,
      },
    });
  }

  /** La ligne de la réception, à sa première écriture seulement. */
  private async create(row: {
    readonly id: string;
    readonly shipmentId: string;
    readonly shipmentReference: string;
    readonly warehouseId: string;
    readonly binId: string;
    readonly openedAt: Date;
  }): Promise<void> {
    const known = await this.prisma.folieShopStockReceipt.count({ where: { id: row.id } });
    if (known > 0) {
      return;
    }
    try {
      await this.prisma.folieShopStockReceipt.create({ data: row });
    } catch (error: unknown) {
      throw violatedConstraint(error)?.includes("shipment_id") === true
        ? new ReceiptAlreadyOpenError(row.shipmentReference)
        : error;
    }
  }

  private async saveLines(receiptId: string, lines: readonly ReceiptLine[]): Promise<void> {
    const stored = await this.prisma.folieShopStockReceiptLine.findMany({ where: { receiptId } });
    const kept = new Set(lines.map((line) => line.id));
    const gone = stored.filter((row) => !kept.has(row.id)).map((row) => row.id);
    if (gone.length > 0) {
      await this.prisma.folieShopStockReceiptLine.deleteMany({ where: { id: { in: gone } } });
    }
    const before = new Map(stored.map((row) => [row.id, row]));
    let position = Math.max(0, ...stored.map((row) => row.position));
    const added = lines
      .filter((line) => !before.has(line.id))
      .map(({ sku, ...line }) => ({
        ...line,
        receiptId,
        itemRef: sku,
        position: (position += 1),
      }));
    if (added.length > 0) {
      await this.prisma.folieShopStockReceiptLine.createMany({ data: added });
    }
    for (const { id, cartonPieces } of lines) {
      const row = before.get(id);
      if (row !== undefined && row.cartonPieces !== cartonPieces) {
        await this.prisma.folieShopStockReceiptLine.update({
          where: { id },
          data: { cartonPieces },
        });
      }
    }
  }

  private async saveCounts(receiptId: string, counts: readonly ReceiptCount[]): Promise<void> {
    const stored = await this.prisma.folieShopStockReceiptCount.findMany({ where: { receiptId } });
    const before = new Map(stored.map((row) => [row.itemRef, row]));
    for (const { sku, good, damaged, offOrder } of counts) {
      const row = before.get(sku);
      if (row?.good === good && row.damaged === damaged && row.offOrder === offOrder) {
        continue;
      }
      await this.prisma.folieShopStockReceiptCount.upsert({
        where: { receiptId_itemRef: { receiptId, itemRef: sku } },
        create: { receiptId, itemRef: sku, good, damaged, offOrder },
        update: { good, damaged, offOrder },
      });
    }
  }

  private async saveRates(
    receiptId: string,
    rates: readonly ExchangeRateSnapshot[],
  ): Promise<void> {
    for (const { currencyCode, perEuroMicros, ratedOn, source } of rates) {
      const row = { perEuroMicros, ratedOn: new Date(`${ratedOn}T00:00:00.000Z`), source };
      await this.prisma.folieShopStockReceiptRate.upsert({
        where: { receiptId_currencyCode: { receiptId, currencyCode } },
        create: { receiptId, currencyCode, ...row },
        update: row,
      });
    }
  }

  /** Les lectures neuves s'ajoutent ; les écartées se datent. */
  private async saveScans(receipt: Receipt): Promise<void> {
    if (receipt.newScans.length > 0) {
      await this.prisma.folieShopStockReceiptScan.createMany({
        data: receipt.newScans.map(({ target, ...scan }) => ({
          ...scan,
          receiptId: receipt.id,
          targetKind: target?.kind ?? null,
          targetId: target?.id ?? null,
        })),
      });
    }
    for (const { scanId, at } of receipt.dismissals) {
      await this.prisma.folieShopStockReceiptScan.update({
        where: { receiptId_scanId: { receiptId: receipt.id, scanId } },
        data: { dismissedAt: at },
      });
    }
  }

  /** Fige le compté de chaque ligne, et la valeur de celles qui ont reçu. */
  private async saveValues(lines: readonly ReceiptLine[], valued: ValuedReceipt): Promise<void> {
    const received = new Map(valued.lines.map((line) => [line.lineId, line]));
    for (const { id } of lines) {
      const line = received.get(id);
      await this.prisma.folieShopStockReceiptLine.update({
        where: { id },
        data: { good: line?.good ?? 0, damaged: line?.damaged ?? 0 },
      });
    }
    await this.prisma.folieShopStockReceiptLineValue.createMany({
      data: valued.lines.map(({ lineId, unitPriceMinor, goodsMillicents, landedMillicents }) => ({
        lineId,
        unitPriceMinor,
        goodsMillicents,
        landedMillicents,
      })),
    });
  }
}
