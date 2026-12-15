import {
  ADOPTION_HORIZONS,
  type AdoptionCounts,
  type AdoptionHorizon,
  type OrderAdoptionView,
  type RevenuePeriodKey,
} from "@lfd/backoffice-contracts";

import { REVENUE_ORDER_STATUSES } from "../revenue-scope.js";
import type { RevenuePeriods } from "../revenue/revenue-periods.js";

/**
 * Les statuts d'une commande passée : ceux du chiffre d'affaires, et la non
 * retirée. Le client n'est pas venu, mais quelqu'un a bien passé la commande,
 * et c'est ce geste que l'adoption mesure.
 */
export const ADOPTION_ORDER_STATUSES = [...REVENUE_ORDER_STATUSES, "no_show"] as const;

/** Une case : les commandes d'une période et d'un horizon, par porte d'entrée. */
export interface AdoptionTally extends AdoptionCounts {
  readonly period: "current" | "previous";
  readonly horizon: AdoptionHorizon;
}

const NONE: AdoptionCounts = { orders: 0, teamOrders: 0, clientOrders: 0, automaticOrders: 0 };

/** Les trois horizons, toujours présents : sans commande, une ligne vaut zéro. */
export function orderAdoptionOf(
  period: RevenuePeriodKey,
  periods: RevenuePeriods,
  tallies: readonly AdoptionTally[],
): OrderAdoptionView {
  const countsOf = (span: AdoptionTally["period"], horizon: AdoptionHorizon): AdoptionCounts => {
    const tally = tallies.find((each) => each.period === span && each.horizon === horizon);
    if (tally === undefined) {
      return NONE;
    }
    const { orders, teamOrders, clientOrders, automaticOrders } = tally;
    return { orders, teamOrders, clientOrders, automaticOrders };
  };
  return {
    period,
    current: periods.current,
    previous: periods.previous,
    byHorizon: ADOPTION_HORIZONS.map((key) => ({
      key,
      current: countsOf("current", key),
      previous: countsOf("previous", key),
    })),
  };
}
