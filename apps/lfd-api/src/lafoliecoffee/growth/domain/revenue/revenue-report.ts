import type {
  RevenueClient,
  RevenueClientele,
  RevenueFulfillment,
  RevenuePeriodKey,
  RevenuePeriodView,
  RevenueReportView,
  RevenueShare,
} from "@lfd/backoffice-contracts";

import { daysOf, type DaySpan, type RevenuePeriods } from "./revenue-periods.js";

/** Les commandes d'un jour, d'une clientèle et d'un acheminement, en centimes. */
export interface RevenueTally {
  readonly day: string;
  readonly clientele: RevenueClientele;
  readonly fulfillment: RevenueFulfillment;
  readonly orders: number;
  readonly revenueHtCents: number;
  readonly revenueTtcCents: number;
  readonly goodsHtCents: number;
}

const CLIENTELES: readonly RevenueClientele[] = ["pro", "public", "unknown"];
const FULFILLMENTS: readonly RevenueFulfillment[] = ["pickup", "delivery"];

/**
 * **Le rapport du chiffre d'affaires** (pur) : range les cases lues en base
 * entre les deux périodes, remplit à zéro les jours sans vente, et ventile.
 *
 * Toutes les parts viennent des mêmes cases que le total : leur somme le
 * redonne au centime. La clientèle inconnue n'a sa ligne que si elle a vendu.
 */
export function revenueReportOf(
  period: RevenuePeriodKey,
  periods: RevenuePeriods,
  tallies: readonly RevenueTally[],
  topClients: readonly RevenueClient[],
): RevenueReportView {
  const current = within(tallies, periods.current);
  const previous = within(tallies, periods.previous);
  return {
    period,
    current: periodView(periods.current, current),
    previous: periodView(periods.previous, previous),
    byClientele: CLIENTELES.map((key) =>
      shareOf(key, current, previous, (tally) => tally.clientele === key),
    ).filter(
      (share) => share.key !== "unknown" || share.orders > 0 || share.previousRevenueHtCents > 0,
    ),
    byFulfillment: FULFILLMENTS.map((key) =>
      shareOf(key, current, previous, (tally) => tally.fulfillment === key),
    ),
    topClients,
  };
}

function within(tallies: readonly RevenueTally[], span: DaySpan): readonly RevenueTally[] {
  return tallies.filter((tally) => tally.day >= span.from && tally.day <= span.to);
}

function periodView(span: DaySpan, tallies: readonly RevenueTally[]): RevenuePeriodView {
  const byDay = new Map<string, number>();
  for (const tally of tallies) {
    byDay.set(tally.day, (byDay.get(tally.day) ?? 0) + tally.revenueHtCents);
  }
  const orders = sum(tallies, (tally) => tally.orders);
  return {
    ...span,
    orders,
    revenueHtCents: sum(tallies, (tally) => tally.revenueHtCents),
    revenueTtcCents: sum(tallies, (tally) => tally.revenueTtcCents),
    averageBasketHtCents:
      orders === 0 ? null : Math.round(sum(tallies, (tally) => tally.goodsHtCents) / orders),
    days: daysOf(span).map((day) => ({ day, revenueHtCents: byDay.get(day) ?? 0 })),
  };
}

function shareOf<Key extends string>(
  key: Key,
  current: readonly RevenueTally[],
  previous: readonly RevenueTally[],
  belongs: (tally: RevenueTally) => boolean,
): RevenueShare<Key> {
  const mine = current.filter(belongs);
  return {
    key,
    orders: sum(mine, (tally) => tally.orders),
    revenueHtCents: sum(mine, (tally) => tally.revenueHtCents),
    previousRevenueHtCents: sum(previous.filter(belongs), (tally) => tally.revenueHtCents),
  };
}

function sum(tallies: readonly RevenueTally[], pick: (tally: RevenueTally) => number): number {
  return tallies.reduce((total, tally) => total + pick(tally), 0);
}
