import type {
  Prisma,
  FolieEventPurchase as PurchaseRow,
} from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { readTerms, termsColumns } from "../../terms/infrastructure/terms-columns.js";
import type { PurchaseSnapshot, PurchaseState } from "../domain/purchase.js";

const STATES: readonly PurchaseState[] = [
  "open",
  "paid",
  "paid_unfulfilled",
  "refunded_by_hand",
  "refunded",
];

export function purchaseStateOf(value: string): PurchaseState {
  const found = STATES.find((state) => state === value);
  if (found === undefined) {
    throw new CorruptedRecordError("folie_event.purchase.state");
  }
  return found;
}

/** Une ligne `folie_event.purchase` relue ; un état inconnu est une corruption. */
export function purchaseSnapshotOf(row: PurchaseRow): PurchaseSnapshot {
  return {
    id: row.id,
    selectionId: row.selectionId,
    legalEntityId: row.legalEntityId,
    eventId: row.eventId,
    email: row.email,
    name: row.name,
    totalCents: row.totalCents,
    cardAccount: row.cardAccount,
    cardPaymentId: row.cardPaymentId,
    state: purchaseStateOf(row.state),
    overbooked: row.overbooked,
    createdAt: row.createdAt,
    paidAt: row.paidAt,
    refundedByHandBy: row.refundedByHandBy,
    refundedByHandAt: row.refundedByHandAt,
    terms: readTerms(row, "purchase"),
  };
}

/** La commande → la ligne. */
export function purchaseRowOf({
  terms,
  ...purchase
}: PurchaseSnapshot): Prisma.FolieEventPurchaseCreateManyInput {
  return { ...purchase, ...termsColumns(terms) };
}
