import type { InvoiceCriterion } from "../../domain/ports/invoice-finder.js";

/** Query **staff** : les pièces émises qui portent ce numéro, ou ce total. */
export class SearchInvoicesQuery {
  constructor(readonly criterion: InvoiceCriterion) {}
}
