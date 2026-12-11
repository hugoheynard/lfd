import type { RevenueGrain } from "@lfd/backoffice-contracts";

/** Le chiffre d'affaires en barres, par jour, semaine ou mois. */
export class GetRevenueBarsQuery {
  constructor(readonly grain: RevenueGrain) {}
}
