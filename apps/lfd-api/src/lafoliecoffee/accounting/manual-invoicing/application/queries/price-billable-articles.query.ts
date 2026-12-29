import type { BillableLine } from "../../domain/ports/billable-articles.js";
import type { BillableBuyerRequest } from "../billable-buyers.js";

/** Le prix de ces lignes pour cet acheteur, maintenant. */
export class PriceBillableArticlesQuery {
  constructor(
    readonly buyer: BillableBuyerRequest,
    readonly lines: readonly BillableLine[],
  ) {}
}
