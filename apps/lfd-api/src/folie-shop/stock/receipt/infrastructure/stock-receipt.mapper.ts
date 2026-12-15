import type {
  Prisma,
  FolieShopStockReceipt as ReceiptRow,
  FolieShopStockReceiptCount as CountRow,
  FolieShopStockReceiptLine as LineRow,
  FolieShopStockReceiptRate as RateRow,
  FolieShopStockReceiptScan as ScanRow,
} from "../../../../platform/database/client/client.js";
import {
  SET_ASIDE_OUTCOMES,
  type ScanOutcome,
  type SetAsideOutcome,
  type SetAsideScan,
} from "../domain/entities/receipt-scan.js";
import type { ReceiptSnapshot } from "../domain/entities/receipt-state.js";
import type { ExchangeRateSnapshot } from "../domain/value-objects/exchange-rate.js";

export type ReceiptWithParts = ReceiptRow & {
  readonly lines: readonly LineRow[];
  readonly counts: readonly CountRow[];
  readonly rates: readonly RateRow[];
  readonly scans: readonly ScanRow[];
};

/**
 * Ce qu'une réception charge. Des lectures, seulement ce que l'agrégat
 * décide encore : les cartons déjà comptés et les codes mis de côté, jamais
 * les milliers de pièces déjà sommées dans le compté.
 */
export const RECEIPT_PARTS = {
  lines: { orderBy: { position: "asc" } },
  counts: { orderBy: { itemRef: "asc" } },
  rates: { orderBy: { currencyCode: "asc" } },
  scans: {
    where: {
      OR: [
        { targetKind: "carton", outcome: "counted" },
        { outcome: { in: [...SET_ASIDE_OUTCOMES] }, dismissedAt: null },
      ],
    },
    orderBy: [{ scannedAt: "asc" }, { scanId: "asc" }],
  },
} satisfies Prisma.FolieShopStockReceiptInclude;

export function toSnapshot(row: ReceiptWithParts): ReceiptSnapshot {
  return {
    id: row.id,
    shipmentId: row.shipmentId,
    shipmentReference: row.shipmentReference,
    warehouseId: row.warehouseId,
    binId: row.binId,
    status: row.status,
    openedAt: row.openedAt,
    validatedAt: row.validatedAt,
    lines: row.lines.map((line) => ({
      id: line.id,
      orderItemId: line.orderItemId,
      orderReference: line.orderReference,
      supplierName: line.supplierName,
      currencyCode: line.currencyCode,
      sku: line.itemRef,
      expected: line.expected,
      attached: line.attached,
      cartonPieces: line.cartonPieces,
    })),
    counts: row.counts.map(({ itemRef, good, damaged, offOrder }) => ({
      sku: itemRef,
      good,
      damaged,
      offOrder,
    })),
    rates: row.rates.map(toRate),
    countedCartons: row.scans.flatMap((scan) =>
      scan.outcome === "counted" && scan.targetId !== null ? [scan.targetId] : [],
    ),
    setAside: row.scans.flatMap(toSetAside),
  };
}

function toRate(row: RateRow): ExchangeRateSnapshot {
  return {
    currencyCode: row.currencyCode,
    perEuroMicros: row.perEuroMicros,
    ratedOn: row.ratedOn.toISOString().slice(0, 10),
    source: row.source,
  };
}

function toSetAside(scan: ScanRow): readonly SetAsideScan[] {
  const { scanId, code, outcome, condition } = scan;
  return isSetAside(outcome) ? [{ scanId, code, outcome, condition }] : [];
}

function isSetAside(outcome: ScanOutcome): outcome is SetAsideOutcome {
  return outcome === "unknown_code" || outcome === "ambiguous_code";
}
