import type { ManualInvoicesQuery } from "@lfd/backoffice-contracts";

/** Les factures libres et leurs avoirs, filtrés. */
export class ListManualInvoicesQuery {
  constructor(readonly filters: ManualInvoicesQuery) {}
}
