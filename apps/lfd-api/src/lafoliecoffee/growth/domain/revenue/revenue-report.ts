import type {
  DeliveryFeeTotals,
  RevenueActivityShare,
  RevenueClient,
  RevenueClientele,
  RevenueDay,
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

/** Les livraisons d'une des deux périodes, additionnées en base. */
export interface DeliveryFeeTally extends DeliveryFeeTotals {
  readonly period: "current" | "previous";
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
  deliveryFees: readonly DeliveryFeeTally[],
  topClients: readonly RevenueClient[],
  byActivity: readonly RevenueActivityShare[],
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
    byActivity,
    activityRevenueHtCents: byActivity.reduce((total, share) => total + share.revenueHtCents, 0),
    deliveryFees: {
      current: feesOf(deliveryFees, "current"),
      previous: feesOf(deliveryFees, "previous"),
    },
    topClients,
  };
}

const NO_DELIVERY: DeliveryFeeTotals = {
  orders: 0,
  revenueHtCents: 0,
  feesHtCents: 0,
  offeredOrders: 0,
  offeredClients: 0,
  offeredCompanies: 0,
  waivedHtCents: 0,
  waivedByThresholdHtCents: 0,
  waivedByPromotionHtCents: 0,
};

function feesOf(
  tallies: readonly DeliveryFeeTally[],
  period: DeliveryFeeTally["period"],
): DeliveryFeeTotals {
  const found = tallies.find((tally) => tally.period === period);
  if (found === undefined) {
    return NO_DELIVERY;
  }
  const { period: _period, ...totals } = found;
  return totals;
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
    days: accumulate(daysOf(span), byDay),
  };
}

/** Le CA de chaque jour et son cumul : le dernier jour porte le total de la période. */
function accumulate(
  days: readonly string[],
  byDay: ReadonlyMap<string, number>,
): readonly RevenueDay[] {
  let cumulativeHtCents = 0;
  return days.map((day) => {
    const revenueHtCents = byDay.get(day) ?? 0;
    cumulativeHtCents += revenueHtCents;
    return { day, revenueHtCents, cumulativeHtCents };
  });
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
