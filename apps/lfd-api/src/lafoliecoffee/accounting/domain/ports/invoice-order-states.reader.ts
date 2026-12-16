import type { OrderCollectionStateName } from "../entities/order-collection.js";

/**
 * Port de LECTURE : l'état d'encaissement de chaque bon d'une facture, les
 * bons sans rien à régler exclus. Un bon sans ligne vaut `due`. Lu par lot.
 */
export abstract class InvoiceOrderStatesReader {
  abstract statesOf(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly OrderCollectionStateName[]>>;
}
