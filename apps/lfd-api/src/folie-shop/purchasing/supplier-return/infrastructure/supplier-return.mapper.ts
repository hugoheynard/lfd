import type { Prisma } from "../../../../platform/database/client/client.js";
import { dayOf } from "../../purchase-order/infrastructure/purchase-order.mapper.js";
import type {
  ReturnSettled,
  SupplierReturnLine,
  SupplierReturnSnapshot,
} from "../domain/entities/supplier-return-state.js";

export const RETURN_PARTS = {
  lines: { orderBy: { position: "asc" } },
  credit: true,
} satisfies Prisma.FolieShopSupplierReturnInclude;

export type ReturnWithParts = Prisma.FolieShopSupplierReturnGetPayload<{
  include: typeof RETURN_PARTS;
}>;

/** Ligne → instantané du retour, lignes par rang, avoir compris. */
export function toSnapshot(row: ReturnWithParts): SupplierReturnSnapshot {
  return {
    id: row.id,
    reference: row.reference,
    supplierId: row.supplierId,
    orderId: row.orderId,
    status: row.status,
    draftedAt: row.draftedAt,
    shippedAt: row.shippedAt,
    settledAt: row.settledAt,
    cancelledAt: row.cancelledAt,
    settlement: settlementOf(row),
    lines: row.lines.map(toLine),
  };
}

function toLine({
  returnId: _return,
  itemRef,
  ...line
}: ReturnWithParts["lines"][number]): SupplierReturnLine {
  return { ...line, sku: itemRef };
}

/** Un avoir, ou un refus motivé : la base tient que l'un exclut l'autre. */
function settlementOf({ credit, refusalReason }: ReturnWithParts): ReturnSettled | null {
  if (credit !== null) {
    const { number, issuedOn, currencyCode, amountMinor, perEuroMicros, valueMillicents } = credit;
    return {
      outcome: "credited",
      credit: {
        ...{ number, currencyCode, amountMinor, perEuroMicros, valueMillicents },
        issuedOn: dayOf(issuedOn),
      },
    };
  }
  return refusalReason === null ? null : { outcome: "refused", refusalReason };
}
