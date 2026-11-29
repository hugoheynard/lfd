import { addDays, weekdayOf } from "@lfd/contracts";

/** Une suite de jours de Paris `[from, to[`, en `AAAA-MM-JJ`. */
export interface DayWindow {
  readonly from: string;
  readonly to: string;
}

/**
 * Ce qu'on compte d'une période demandée. `measured: false` : elle finit
 * avant le jour de mesure, et rien n'y est compté — « non mesurée », jamais
 * 100 %.
 */
export type MeasuredPeriod =
  { readonly measured: false } | { readonly measured: true; readonly window: DayWindow };

/** Une semaine de la courbe : son lundi, et les jours qui y sont comptés (`null` : non mesurée). */
export interface CurveWeek {
  readonly weekStart: string;
  readonly window: DayWindow | null;
}

const DAYS_PER_WEEK = 7;
/** `weekdayOf` compte depuis le dimanche (0) ; la semaine de Paris part du lundi. */
const MONDAY_SHIFT = 6;

/** `AAAA-MM-JJ` se compare comme une chaîne : l'ordre lexical est l'ordre des jours. */
function laterOf(a: string, b: string): string {
  return a > b ? a : b;
}

function earlierOf(a: string, b: string): string {
  return a < b ? a : b;
}

/** Une fenêtre sans aucun jour. */
export function isEmptyWindow(window: DayWindow): boolean {
  return window.from >= window.to;
}

/**
 * Les jours réellement comptés d'une fenêtre : pas avant le jour de mesure
 * (les rattrapages n'étaient pas tracés), pas à partir d'aujourd'hui (une
 * commande du jour a encore le temps de passer par le flux). `null` quand la
 * fenêtre finit avant le jour de mesure. Une fenêtre future rend une fenêtre
 * vide, qui se compte à zéro.
 */
function boundedWindowOf(asked: DayWindow, measureDay: string, today: string): DayWindow | null {
  if (asked.to <= measureDay) {
    return null;
  }
  const from = laterOf(asked.from, measureDay);
  return { from, to: laterOf(from, earlierOf(asked.to, today)) };
}

/**
 * **La période comptée** : la période demandée, bornée au jour de mesure et
 * à aujourd'hui. Le jour de mesure est compté — le taux se dit « mesuré
 * depuis » ce jour.
 */
export function measuredPeriodOf(
  asked: DayWindow,
  measureDay: string,
  today: string,
): MeasuredPeriod {
  const window = boundedWindowOf(asked, measureDay, today);
  return window === null ? { measured: false } : { measured: true, window };
}

/** Le lundi de la semaine d'un jour. */
export function weekStartOf(day: string): string {
  return addDays(day, -((weekdayOf(day) + MONDAY_SHIFT) % DAYS_PER_WEEK));
}

/**
 * **Les semaines de la courbe** : les `count` dernières, du lundi au
 * dimanche, la semaine en cours comprise, de la plus ancienne à la plus
 * récente. Chacune est bornée comme une période — au jour de mesure et à
 * aujourd'hui.
 */
export function curveWeeksOf(today: string, measureDay: string, count: number): CurveWeek[] {
  const current = weekStartOf(today);
  return Array.from({ length: count }, (_, index) => {
    const weekStart = addDays(current, -DAYS_PER_WEEK * (count - 1 - index));
    const asked = { from: weekStart, to: addDays(weekStart, DAYS_PER_WEEK) };
    return { weekStart, window: boundedWindowOf(asked, measureDay, today) };
  });
}

/** La plus petite fenêtre qui couvre toutes celles qui comptent un jour ; `null` s'il n'y en a aucune. */
export function spanOf(windows: readonly (DayWindow | null)[]): DayWindow | null {
  return windows.reduce<DayWindow | null>((span, window) => {
    if (window === null || isEmptyWindow(window)) {
      return span;
    }
    return span === null
      ? window
      : { from: earlierOf(span.from, window.from), to: laterOf(span.to, window.to) };
  }, null);
}
