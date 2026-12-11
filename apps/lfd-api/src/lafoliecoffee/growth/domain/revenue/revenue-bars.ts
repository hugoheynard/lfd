import { addDays, weekdayOf } from "@lfd/contracts";
import {
  REVENUE_BAR_COUNTS,
  type RevenueBar,
  type RevenueClientele,
  type RevenueGrain,
} from "@lfd/backoffice-contracts";

import { monthsEndingAt } from "../made-to-order/made-to-order-period.js";
import type { DaySpan } from "./revenue-periods.js";
import type { RevenueTally } from "./revenue-report.js";

/**
 * **Les barres d'un pas de temps**, de la plus ancienne à celle en cours, qui
 * s'arrête aujourd'hui. La semaine commence le lundi ; les barres se touchent
 * sans trou ni recouvrement.
 */
export function barSpansOf(today: string, grain: RevenueGrain): readonly DaySpan[] {
  const starts = barStartsOf(today, grain);
  return starts.map((from, index) => {
    const next = starts[index + 1];
    return { from, to: next === undefined ? today : addDays(next, -1) };
  });
}

function barStartsOf(today: string, grain: RevenueGrain): readonly string[] {
  const count = REVENUE_BAR_COUNTS[grain];
  if (grain === "month") {
    return monthsEndingAt(today.slice(0, 7), count).map((month) => `${month}-01`);
  }
  const step = grain === "week" ? 7 : 1;
  // `weekdayOf` compte depuis dimanche ; lundi est à zéro jour de lui-même.
  const last = grain === "week" ? addDays(today, -((weekdayOf(today) + 6) % 7)) : today;
  return Array.from({ length: count }, (_, index) => addDays(last, (index - count + 1) * step));
}

/** Le CA de chaque barre (pur) : une barre sans vente vaut zéro, elle ne disparaît pas. */
export function revenueBarsOf(
  spans: readonly DaySpan[],
  tallies: readonly RevenueTally[],
): readonly RevenueBar[] {
  return spans.map((span) => {
    const mine = tallies.filter((tally) => tally.day >= span.from && tally.day <= span.to);
    const htOf = (clientele: RevenueClientele): number =>
      mine
        .filter((tally) => tally.clientele === clientele)
        .reduce((sum, tally) => sum + tally.revenueHtCents, 0);
    return {
      ...span,
      orders: mine.reduce((sum, tally) => sum + tally.orders, 0),
      revenueHtCents: mine.reduce((sum, tally) => sum + tally.revenueHtCents, 0),
      byClienteleHtCents: { pro: htOf("pro"), public: htOf("public"), unknown: htOf("unknown") },
    };
  });
}
