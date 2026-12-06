import type {
  FlowRateCountsView,
  FlowRateDetailView,
  FlowRateView,
  FlowRateWeekView,
} from "@lfd/backoffice-contracts";

import type {
  FlowGestureCount,
  FlowGestureCounts,
  FlowWeekCounts,
} from "../../domain/ports/flow-rate.reader.js";
import type {
  CurveWeek,
  DayWindow,
  MeasuredPeriod,
} from "../../domain/services/flow-rate-period.js";
import {
  byFulfillmentOf,
  bySettlementOf,
  NO_COUNTS,
  sumOf,
  tallyOf,
  type FlowCell,
  type FlowTally,
} from "../../domain/services/flow-rate-tally.js";

/** Ce que le handler a lu, rangé pour la vue. */
export interface FlowRateReadings {
  readonly asked: DayWindow;
  readonly measureDay: string;
  readonly period: MeasuredPeriod;
  readonly cells: readonly FlowCell[];
  readonly gestures: FlowGestureCounts;
  readonly weeks: readonly CurveWeek[];
  readonly weekly: readonly FlowWeekCounts[];
}

function countsViewOf(tally: FlowTally): FlowRateCountsView {
  return {
    served: tally.served,
    adjusted: tally.adjusted,
    suffering: tally.suffering,
    passed: tally.passed,
    rate: tally.rate,
  };
}

/** Le plus fréquent d'abord ; à égalité, l'ordre du code, pour un affichage stable. */
function byFrequency(a: FlowGestureCount, b: FlowGestureCount): number {
  return b.gestures - a.gestures || a.code.localeCompare(b.code);
}

function detailOf(cells: readonly FlowCell[], gestures: FlowGestureCounts): FlowRateDetailView {
  return {
    byGesture: [...gestures.byGesture]
      .sort(byFrequency)
      .map(({ code, gestures: count, orders }) => ({ gesture: code, gestures: count, orders })),
    byReason: [...gestures.byReason]
      .sort(byFrequency)
      .map(({ code, gestures: count, orders }) => ({ reasonCode: code, gestures: count, orders })),
    byFulfillment: byFulfillmentOf(cells).map(({ fulfillment, tally }) => ({
      fulfillment,
      ...countsViewOf(tally),
    })),
    bySettlement: bySettlementOf(cells).map(({ settlement, tally }) => ({
      settlement,
      ...countsViewOf(tally),
    })),
  };
}

/** Chaque semaine de la courbe ; une semaine mesurée sans commande se compte à zéro. */
function curveOf(
  weeks: readonly CurveWeek[],
  weekly: readonly FlowWeekCounts[],
): FlowRateWeekView[] {
  const countsOf = new Map(weekly.map((week) => [week.weekStart, week]));
  return weeks.map(({ weekStart, window }) => ({
    weekStart,
    measured: window !== null,
    ...countsViewOf(tallyOf(window === null ? NO_COUNTS : (countsOf.get(weekStart) ?? NO_COUNTS))),
  }));
}

/**
 * **La vue du taux** : la période (non mesurée : comptes à zéro, taux
 * `null`, détail vide), son détail, et la courbe.
 */
export function flowRateViewOf(readings: FlowRateReadings): FlowRateView {
  const { asked, period } = readings;
  return {
    from: asked.from,
    to: asked.to,
    measuredFrom: readings.measureDay,
    measured: period.measured,
    counted: period.measured ? { from: period.window.from, to: period.window.to } : null,
    ...countsViewOf(tallyOf(sumOf(readings.cells))),
    detail: detailOf(readings.cells, readings.gestures),
    curve: curveOf(readings.weeks, readings.weekly),
  };
}
