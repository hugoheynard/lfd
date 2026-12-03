import type { InvoiceOrderReference } from "../../entities/invoice.types.js";
import {
  ACCOUNT_ORDER_GUARDS,
  guardOrders,
  type GuardedOrderReferences,
} from "../guarded-order-references.js";

/** Des bons cités, gardés sur le chemin des bons au compte sans rien qui les retienne. */
export function guarded(orders: readonly InvoiceOrderReference[]): GuardedOrderReferences {
  return guardOrders(
    orders.map((cited) => ({
      cited,
      facts: { unsettled: false, notPointed: false, adjustmentPendingSince: null },
    })),
    ACCOUNT_ORDER_GUARDS,
  );
}

/** L'entrée de `invoiceFromDossier` d'une spec : ses bons gardés sans rien qui les retienne. */
export function guardedDossierInput<
  I extends { readonly orders: readonly InvoiceOrderReference[] },
  C,
>(
  input: I,
  computed: C,
): Omit<I, "orders"> & { readonly orders: GuardedOrderReferences; readonly computed: C } {
  return { ...input, orders: guarded(input.orders), computed };
}
