import type { RevenueGrain } from "@lfd/backoffice-contracts";

/** Qui passe les commandes, jour par jour, semaine par semaine ou mois par mois. */
export class GetOrderAdoptionTrendQuery {
  constructor(readonly grain: RevenueGrain) {}
}
