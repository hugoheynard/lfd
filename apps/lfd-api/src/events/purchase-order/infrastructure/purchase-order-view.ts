import type { EventPurchaseOrderView } from "@lfd/backoffice-contracts";

import { purchaseOrderChanges } from "../domain/services/purchase-order-changes.js";
import {
  purchaseOrderDraft,
  type PurchaseOrderSource,
} from "../domain/services/purchase-order-draft.js";
import type { PurchaseOrderState } from "../domain/entities/purchase-order.js";
import { type PurchaseOrderRow, purchaseOrderStateFromRow } from "./purchase-order-row.mapper.js";

/** Une version, avec le nom d'aujourd'hui de son fournisseur. */
export type PurchaseOrderViewRow = PurchaseOrderRow & {
  readonly supplier: { readonly name: string };
};

/**
 * **Les bons d'une commande**, dans l'ordre des lignes reçues. Le retard d'un
 * bon en vigueur se calcule, il ne se marque pas : aucun geste sur l'événement
 * n'a à penser aux bons.
 */
export function purchaseOrderViews(
  rows: readonly PurchaseOrderViewRow[],
  now: Omit<PurchaseOrderSource, "supplier">,
): readonly EventPurchaseOrderView[] {
  const versions = rows.map((row) => ({
    state: purchaseOrderStateFromRow(row),
    supplier: { id: row.supplierId, name: row.supplier.name },
  }));
  const states = versions.map(({ state }) => state);
  return versions.map(({ state, supplier }) => {
    const previous = previousOf(state, states);
    return {
      id: state.id,
      number: state.number,
      version: state.version,
      supplierId: state.supplierId,
      supplierName: state.content.supplierName,
      status: state.status,
      lineCount: state.content.lines.length,
      issuedAt: state.issuedAt.toISOString(),
      changes: previous === null ? [] : purchaseOrderChanges(previous, state),
      pendingChanges:
        state.status === "issued"
          ? purchaseOrderChanges(state, purchaseOrderDraft({ ...now, supplier }))
          : [],
    };
  });
}

function previousOf(
  state: PurchaseOrderState,
  states: readonly PurchaseOrderState[],
): PurchaseOrderState | null {
  return (
    states.find(
      ({ supplierId, version }) => supplierId === state.supplierId && version === state.version - 1,
    ) ?? null
  );
}
