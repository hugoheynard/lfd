import type { RevenuePeriodKey } from "@lfd/backoffice-contracts";

/** Qui passe les commandes, sur une période comparée à la précédente. */
export class GetOrderAdoptionQuery {
  constructor(readonly period: RevenuePeriodKey) {}
}
