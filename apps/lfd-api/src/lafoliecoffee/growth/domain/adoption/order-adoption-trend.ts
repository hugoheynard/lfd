import type {
  AdoptionAccount,
  AdoptionCounts,
  AdoptionHorizon,
  AdoptionTrendPoint,
  OrderAdoptionTrendView,
  RevenueGrain,
} from "@lfd/backoffice-contracts";

import type { DaySpan } from "../revenue/revenue-periods.js";

/** Une case : les commandes d'un jour et d'un horizon. */
export interface AdoptionDayTally extends AdoptionCounts {
  readonly day: string;
  readonly horizon: AdoptionHorizon;
}

/** Un client, dans un horizon. */
export interface AdoptionAccountTally extends AdoptionAccount {
  readonly horizon: AdoptionHorizon;
}

/** Les jours rangés dans leurs barres ; une barre sans commande reste, à zéro. */
export function orderAdoptionTrendOf(
  grain: RevenueGrain,
  spans: readonly DaySpan[],
  tallies: readonly AdoptionDayTally[],
  accounts: readonly AdoptionAccountTally[],
): OrderAdoptionTrendView {
  return {
    grain,
    points: spans.map((span): AdoptionTrendPoint => {
      const mine = tallies.filter(({ day }) => day >= span.from && day <= span.to);
      return {
        ...span,
        inAdvance: totalOf(mine, "in_advance"),
        immediatePickup: totalOf(mine, "immediate_pickup"),
      };
    }),
    accounts: {
      inAdvance: accountsOf(accounts, "in_advance"),
      immediatePickup: accountsOf(accounts, "immediate_pickup"),
    },
  };
}

function totalOf(tallies: readonly AdoptionDayTally[], horizon: AdoptionHorizon): AdoptionCounts {
  const mine = tallies.filter((tally) => tally.horizon === horizon);
  const sum = (key: keyof AdoptionCounts): number =>
    mine.reduce((total, tally) => total + tally[key], 0);
  return {
    orders: sum("orders"),
    teamOrders: sum("teamOrders"),
    clientOrders: sum("clientOrders"),
    automaticOrders: sum("automaticOrders"),
  };
}

function accountsOf(
  accounts: readonly AdoptionAccountTally[],
  horizon: AdoptionHorizon,
): readonly AdoptionAccount[] {
  return accounts
    .filter((account) => account.horizon === horizon)
    .map(({ horizon: _horizon, ...account }) => account);
}
