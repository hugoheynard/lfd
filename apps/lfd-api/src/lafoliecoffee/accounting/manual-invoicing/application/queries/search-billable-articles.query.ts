import type { BillableBuyerRequest } from "../billable-buyers.js";

/** Les articles des catalogues dont le nom ou la référence contient le texte, pour cet acheteur. */
export class SearchBillableArticlesQuery {
  constructor(
    readonly buyer: BillableBuyerRequest,
    readonly text: string,
  ) {}
}
