import type { RevenuePaymentModeGrain } from "@lfd/backoffice-contracts";

/** L'évolution du CA pro par mode de paiement, par semaine ou par mois. */
export class GetRevenuePaymentModesTrendQuery {
  constructor(readonly grain: RevenuePaymentModeGrain) {}
}
