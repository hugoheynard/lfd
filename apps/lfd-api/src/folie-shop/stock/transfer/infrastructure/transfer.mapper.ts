import type {
  Prisma,
  FolieShopStockTransfer as TransferRow,
  FolieShopStockTransferCount as CountRow,
  FolieShopStockTransferLine as LineRow,
  FolieShopStockTransferPick as PickRow,
  FolieShopStockTransferScan as ScanRow,
} from "../../../../platform/database/client/client.js";
import type { TransferSnapshot } from "../domain/entities/transfer-state.js";

export type TransferWithParts = TransferRow & {
  readonly lines: readonly LineRow[];
  readonly picks: readonly PickRow[];
  readonly counts: readonly CountRow[];
  readonly scans: readonly ScanRow[];
};

/**
 * Ce qu'un transfert charge. Des lectures, seulement les codes inconnus pas
 * encore écartés : les autres sont déjà sommées dans le pris et le compté.
 */
export const TRANSFER_PARTS = {
  lines: { orderBy: { position: "asc" } },
  picks: { orderBy: [{ itemRef: "asc" }, { binId: "asc" }] },
  counts: { orderBy: { itemRef: "asc" } },
  scans: {
    where: { itemRef: null, dismissedAt: null },
    orderBy: [{ scannedAt: "asc" }, { scanId: "asc" }],
  },
} satisfies Prisma.FolieShopStockTransferInclude;

export function toSnapshot(row: TransferWithParts): TransferSnapshot {
  return {
    id: row.id,
    reference: row.reference,
    originId: row.originId,
    destinationId: row.destinationId,
    status: row.status,
    expectedArrivalOn: dayOf(row.expectedArrivalOn),
    receivingBinId: row.receivingBinId,
    draftedAt: row.draftedAt,
    preparedAt: row.preparedAt,
    shippedAt: row.shippedAt,
    receivedAt: row.receivedAt,
    cancelledAt: row.cancelledAt,
    lines: row.lines.map(({ itemRef, quantity, received, lost, lossReason }) => ({
      sku: itemRef,
      quantity,
      received,
      lost,
      lossReason,
    })),
    picks: row.picks.map(({ binId, itemRef, quantity }) => ({ binId, sku: itemRef, quantity })),
    counts: row.counts.map(({ itemRef, counted }) => ({ sku: itemRef, counted })),
    setAside: row.scans.map(({ phase, scanId, code, binId }) => ({ phase, scanId, code, binId })),
  };
}

/** Le jour d'une colonne `DATE`. */
export function dayOf(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

export function dateColumnOf(day: string | null): Date | null {
  return day === null ? null : new Date(`${day}T00:00:00.000Z`);
}
