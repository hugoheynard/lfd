import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { perEuroMicrosOf } from "../../receipt/domain/value-objects/exchange-rate.js";
import type { EnteredLine, EnteredReceipt } from "../domain/entered-receipt.js";
import { EnteredReceiptsReader } from "../domain/ports/entered-receipts.reader.js";

/** Les lignes qui ont reçu des pièces sont celles qui ont une valeur écrite. */
const ENTERED_PARTS = {
  rates: { select: { currencyCode: true, perEuroMicros: true } },
  lines: {
    where: { value: { isNot: null } },
    include: { value: { select: { goodsMillicents: true } } },
    orderBy: { position: "asc" },
  },
} satisfies Prisma.FolieShopStockReceiptInclude;

type EnteredRow = Prisma.FolieShopStockReceiptGetPayload<{ include: typeof ENTERED_PARTS }>;

/** Adaptateur Prisma : la réception validée, et l'adresse de naissance de son entrepôt. */
@Injectable()
export class PrismaEnteredReceiptsReader extends EnteredReceiptsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofShipment(shipmentId: string): Promise<EnteredReceipt | null> {
    const [receipt] = await this.read({ shipmentId });
    return receipt ?? null;
  }

  async byIds(ids: readonly string[]): Promise<ReadonlyMap<string, EnteredReceipt>> {
    if (ids.length === 0) {
      return new Map();
    }
    const receipts = await this.read({ id: { in: [...ids] } });
    return new Map(receipts.map((receipt) => [receipt.id, receipt]));
  }

  private async read(
    where: Prisma.FolieShopStockReceiptWhereInput,
  ): Promise<readonly EnteredReceipt[]> {
    const rows = await this.prisma.folieShopStockReceipt.findMany({
      where: { ...where, status: "validated" },
      include: ENTERED_PARTS,
      orderBy: [{ validatedAt: "asc" }, { id: "asc" }],
    });
    const bins = await this.prisma.folieShopStockBin.findMany({
      where: { locationId: { in: rows.map((row) => row.warehouseId) }, founding: true },
      select: { id: true, locationId: true },
    });
    const founding = new Map(bins.map((bin) => [bin.locationId, bin.id]));
    return rows.map((row) => ({
      id: row.id,
      place: { locationId: row.warehouseId, binId: founding.get(row.warehouseId) ?? "" },
      lines: row.lines.map((line) => toLine(line, row.rates)),
    }));
  }
}

function toLine(line: EnteredRow["lines"][number], rates: EnteredRow["rates"]): EnteredLine {
  return {
    orderItemId: line.orderItemId,
    sku: line.itemRef,
    pieces: (line.good ?? 0) + (line.damaged ?? 0),
    goodsMillicents: line.value?.goodsMillicents ?? 0n,
    perEuroMicros: perEuroMicrosOf(line.currencyCode, rates),
  };
}
