import type { ManualQuotesQuery } from "@lfd/backoffice-contracts";

/** Les devis libres, les plus récents d'abord, filtrés par société et par état. */
export class ListManualQuotesQuery {
  constructor(readonly filters: ManualQuotesQuery) {}
}
