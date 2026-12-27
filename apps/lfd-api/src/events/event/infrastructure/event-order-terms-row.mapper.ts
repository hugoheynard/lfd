import type { EventOrderTerms as EventOrderTermsRow } from "../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../platform/database/json-columns.js";
import type { EventOrderTermsRecord } from "../domain/entities/event-state.js";
import type { EventDepositValue } from "../domain/value-objects/event-deposit.js";
import {
  EVENT_SETTLEMENTS,
  EventOrderTerms,
  type EventOrderTermsState,
  type EventSettlement,
} from "../domain/value-objects/event-order-terms.js";

/** Ligne → termes et leur auteur ; le value object revalide. */
export function orderTermsRecordFromRow(row: EventOrderTermsRow): EventOrderTermsRecord {
  return {
    terms: EventOrderTerms.rehydrate(orderTermsStateFromRow(row)),
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt,
  };
}

/** Ligne → état nu : ce que la lecture sert, sans rejouer de règle. */
export function orderTermsStateFromRow(row: EventOrderTermsRow): EventOrderTermsState {
  return {
    companyId: row.companyId,
    companyName: row.companyName,
    buyerUserId: row.buyerUserId,
    buyerName: row.buyerName,
    settlement: settlementFrom(row.settlement),
    deposit: depositFromRow(row),
  };
}

/** Termes → colonnes. */
export function orderTermsColumns(record: EventOrderTermsRecord) {
  const { terms, updatedBy, updatedAt } = record;
  return {
    companyId: terms.companyId,
    companyName: terms.companyName,
    buyerUserId: terms.buyerUserId,
    buyerName: terms.buyerName,
    settlement: terms.settlement,
    ...depositColumns(terms.deposit),
    updatedBy,
    updatedAt,
  };
}

function depositColumns(deposit: EventDepositValue | null) {
  return {
    depositKind: deposit?.kind ?? null,
    depositAmountCents: deposit?.kind === "amount" ? deposit.amountCents : null,
    depositPercent: deposit?.kind === "percent" ? deposit.percent : null,
  };
}

function depositFromRow(row: EventOrderTermsRow): EventDepositValue | null {
  if (row.depositKind === null) {
    return null;
  }
  if (row.depositKind === "amount" && row.depositAmountCents !== null) {
    return { kind: "amount", amountCents: row.depositAmountCents };
  }
  if (row.depositKind === "percent" && row.depositPercent !== null) {
    return { kind: "percent", percent: row.depositPercent };
  }
  throw new CorruptedRecordError("event_order_terms.deposit_kind");
}

function settlementFrom(value: string): EventSettlement {
  const known = EVENT_SETTLEMENTS.find((settlement) => settlement === value);
  if (known === undefined) {
    throw new CorruptedRecordError("event_order_terms.settlement");
  }
  return known;
}
