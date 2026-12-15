import type { Prisma } from "../../../../platform/database/client/client.js";
import { dayOf } from "../../purchase-order/infrastructure/purchase-order.mapper.js";
import type { SettledPieces, SupplierInvoiceLine } from "../domain/entities/invoice-line.js";
import type { SupplierInvoiceSnapshot } from "../domain/entities/supplier-invoice.js";

export const INVOICE_PARTS = {
  lines: {
    include: { acceptedGaps: { orderBy: { kind: "asc" } } },
    orderBy: { position: "asc" },
  },
} satisfies Prisma.FolieShopSupplierInvoiceInclude;

export type InvoiceWithParts = Prisma.FolieShopSupplierInvoiceGetPayload<{
  include: typeof INVOICE_PARTS;
}>;
type LineRow = InvoiceWithParts["lines"][number];

/** Ligne → instantané de la facture, lignes par rang. */
export function toSnapshot(row: InvoiceWithParts): SupplierInvoiceSnapshot {
  return {
    id: row.id,
    supplierId: row.supplierId,
    number: row.number,
    issuedOn: dayOf(row.issuedOn),
    currencyCode: row.currencyCode,
    status: row.status,
    draftedAt: row.draftedAt,
    validatedAt: row.validatedAt,
    cancelledAt: row.cancelledAt,
    reversedAt: row.reversedAt,
    reversalReason: row.reversalReason,
    lines: row.lines.map(toLine),
  };
}

export function toLine(row: LineRow): SupplierInvoiceLine {
  return {
    orderItemId: row.orderItemId,
    position: row.position,
    pieces: row.pieces,
    unitPriceMinor: row.unitPriceMinor,
    acceptedGaps: row.acceptedGaps.map(({ kind, pieces, unitGapMinor, reason, acceptedAt }) => ({
      kind,
      pieces,
      unitGapMinor,
      reason,
      acceptedAt,
    })),
    settled: settledOf(row),
  };
}

function settledOf(row: LineRow): SettledPieces | null {
  const { orderedPieces, receivedPieces, invoicedBeforePieces } = row;
  return orderedPieces === null || receivedPieces === null || invoicedBeforePieces === null
    ? null
    : { ordered: orderedPieces, received: receivedPieces, invoicedBefore: invoicedBeforePieces };
}
