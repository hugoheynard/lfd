import {
  FLOW_RATE_FULFILLMENTS,
  FLOW_RATE_SETTLEMENTS,
  type FlowRateFulfillment,
  type FlowRateSettlement,
} from "@lfd/backoffice-contracts";

import { FlowRateCountsInconsistentError } from "../errors/flow-rate-errors.js";

/**
 * Ce qu'on compte sur un ensemble de commandes servies. Une commande compte
 * une fois : `adjusted` si elle a au moins un rattrapage ; `suffering` si
 * elle n'en a aucun mais n'est pas remise ou garde un arrêt ouvert.
 */
export interface FlowCounts {
  readonly served: number;
  readonly adjusted: number;
  readonly suffering: number;
}

/** Les comptes, les passées par le flux, et le taux. */
export interface FlowTally extends FlowCounts {
  readonly passed: number;
  /** En pour cent, arrondi à l'unité ; `null` sans commande servie. */
  readonly rate: number | null;
}

/** Les comptes d'un mode d'acheminement croisé avec un règlement : la maille que la requête rend. */
export interface FlowCell extends FlowCounts {
  readonly fulfillment: FlowRateFulfillment;
  readonly settlement: FlowRateSettlement;
}

const PERCENT = 100;

export const NO_COUNTS: FlowCounts = { served: 0, adjusted: 0, suffering: 0 };

/**
 * **Le taux d'un ensemble** : passées = servies − rattrapées − en souffrance,
 * taux = passées / servies. Sans commande servie, il n'y a pas de taux — pas
 * 100 %. Des comptes qui se contredisent refusent.
 *
 * @throws {FlowRateCountsInconsistentError} un compte négatif, ou plus de
 *   rattrapées et de souffrances que de servies.
 */
export function tallyOf(counts: FlowCounts): FlowTally {
  const { served, adjusted, suffering } = counts;
  const passed = served - adjusted - suffering;
  if (adjusted < 0 || suffering < 0 || passed < 0) {
    throw new FlowRateCountsInconsistentError(served, adjusted, suffering);
  }
  return {
    served,
    adjusted,
    suffering,
    passed,
    rate: served === 0 ? null : Math.round((passed * PERCENT) / served),
  };
}

/** La somme de plusieurs comptes. */
export function sumOf(counts: readonly FlowCounts[]): FlowCounts {
  return counts.reduce<FlowCounts>(
    (total, next) => ({
      served: total.served + next.served,
      adjusted: total.adjusted + next.adjusted,
      suffering: total.suffering + next.suffering,
    }),
    NO_COUNTS,
  );
}

/** Le taux de chaque mode d'acheminement, dans l'ordre du contrat — un mode sans commande compris. */
export function byFulfillmentOf(
  cells: readonly FlowCell[],
): { readonly fulfillment: FlowRateFulfillment; readonly tally: FlowTally }[] {
  return FLOW_RATE_FULFILLMENTS.map((fulfillment) => ({
    fulfillment,
    tally: tallyOf(sumOf(cells.filter((cell) => cell.fulfillment === fulfillment))),
  }));
}

/** Le taux de chaque règlement, dans l'ordre du contrat — un règlement sans commande compris. */
export function bySettlementOf(
  cells: readonly FlowCell[],
): { readonly settlement: FlowRateSettlement; readonly tally: FlowTally }[] {
  return FLOW_RATE_SETTLEMENTS.map((settlement) => ({
    settlement,
    tally: tallyOf(sumOf(cells.filter((cell) => cell.settlement === settlement))),
  }));
}
