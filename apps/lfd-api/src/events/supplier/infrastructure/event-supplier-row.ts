import type { EventSupplier as EventSupplierRow } from "../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../platform/database/json-columns.js";
import {
  EVENT_SUPPLIER_KINDS,
  type EventSupplierKind,
  type EventSupplierState,
} from "../domain/entities/event-supplier.js";
import type { EventSupplierAccountState } from "../domain/value-objects/event-supplier-account.js";

/** Une ligne de `events.supplier` → état du domaine. */
export function eventSupplierStateFromRow(row: EventSupplierRow): EventSupplierState {
  return {
    id: row.id,
    name: row.name,
    kind: eventSupplierKindFrom(row.kind),
    account: accountFromRow(row),
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
  };
}

/** État → ce qu'un geste peut changer ; la nature et l'origine n'y sont pas. */
export function eventSupplierColumns(state: EventSupplierState) {
  return {
    name: state.name,
    companyId: state.account?.companyId ?? null,
    companyName: state.account?.companyName ?? null,
    buyerUserId: state.account?.buyerUserId ?? null,
    buyerName: state.account?.buyerName ?? null,
    updatedBy: state.updatedBy,
    updatedAt: state.updatedAt,
    archivedAt: state.archivedAt,
  };
}

/** Les quatre colonnes ou aucune (`supplier_account_shape`). */
function accountFromRow(row: EventSupplierRow): EventSupplierAccountState | null {
  const { companyId, companyName, buyerUserId, buyerName } = row;
  if (companyId === null) {
    return null;
  }
  if (companyName === null || buyerUserId === null || buyerName === null) {
    throw new CorruptedRecordError("supplier.company_id");
  }
  return { companyId, companyName, buyerUserId, buyerName };
}

export function eventSupplierKindFrom(value: string): EventSupplierKind {
  const known = EVENT_SUPPLIER_KINDS.find((kind) => kind === value);
  if (known === undefined) {
    throw new CorruptedRecordError("supplier.kind");
  }
  return known;
}
