import {
  Invoice,
  type IssueInvoiceInput,
} from "../../../../../invoicing/invoice/domain/entities/invoice.js";
import type { InvoiceOrderReference } from "../../../../../invoicing/invoice/domain/entities/invoice.types.js";
import {
  ACCOUNT_ORDER_GUARDS,
  guardOrders,
  type GuardedOrderReferences,
} from "../guarded-order-references.js";
import { translatedRefusal } from "../invoice-refusal-translation.js";

/**
 * Des bons cités, gardés sur le chemin des bons au compte sans rien qui les
 * retienne. Un bon sans commande nommée prend `o_<référence>`.
 */
export function guarded(
  orders: readonly (InvoiceOrderReference & { readonly orderId?: string })[],
): GuardedOrderReferences {
  return guardOrders(
    orders.map((order) => ({
      cited: { ...order, orderId: order.orderId ?? `o_${order.reference}` },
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

/**
 * `Invoice.issue`, et son refus tel que le staff le lit : la phrase de
 * l'application sur les codes de l'émission (`translatedRefusal`).
 */
export function saidIssue(input: IssueInvoiceInput): Invoice {
  try {
    return Invoice.issue(input);
  } catch (error: unknown) {
    throw translatedRefusal(error);
  }
}
