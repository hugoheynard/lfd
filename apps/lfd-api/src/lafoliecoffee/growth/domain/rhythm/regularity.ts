import { addDays } from "@lfd/contracts";

/** En dessous de quatre semaines, une habitude ne se distingue pas d'un hasard. */
export const MIN_OBSERVED_DAYS = 28;

/** Un ou deux passages ne font pas une habitude. */
export const MIN_ORDER_DAYS = 4;

const DAYS_IN_WEEK = 7;
const PERCENT = 100;

export interface Regularity {
  /** De 0 à 100. */
  readonly score: number;
  /** 1 = lundi … 7 = dimanche, dans l'ordre de la semaine. */
  readonly habitDays: readonly number[];
}

/** 1 = lundi … 7 = dimanche. */
export function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00.000Z`).getUTCDay() || DAYS_IN_WEEK;
}

/**
 * **La régularité d'un client** : à quel point « il commande tel et tel jour de
 * la semaine » résume ce qu'il a fait.
 *
 * Pour un jeu de jours habituels, le score est
 * `rendez-vous tenus / (rendez-vous attendus + commandes hors habitude)`. On
 * retient le jeu qui l'explique le mieux ; aucun seuil n'est à régler. Un
 * client qui commande tous les mardis vaut 100, un mardi sur deux vaut 50, et
 * celui qui s'arrête baisse chaque semaine.
 *
 * @param days les jours distincts où il a commandé, `AAAA-MM-JJ`.
 * @param until le dernier jour jugé : la veille, aujourd'hui n'étant pas fini.
 * @returns `null` faute de recul : moins de quatre semaines, ou de quatre jours de commande.
 */
export function regularityOf(days: readonly string[], until: string): Regularity | null {
  const judged = [...new Set(days)].filter((day) => day <= until).sort();
  const first = judged[0];
  if (
    first === undefined ||
    judged.length < MIN_ORDER_DAYS ||
    addDays(first, MIN_OBSERVED_DAYS - 1) > until
  ) {
    return null;
  }
  const expected = weekdayCounts(daysBetween(first, until));
  const kept = weekdayCounts(judged);
  const weekdays = [...kept.keys()].sort(
    (a, b) => rate(kept, expected, b) - rate(kept, expected, a),
  );

  let best: Regularity = { score: 0, habitDays: [] };
  let bestRatio = 0;
  let hits = 0;
  let due = 0;
  weekdays.forEach((weekday, index) => {
    hits += kept.get(weekday) ?? 0;
    due += expected.get(weekday) ?? 0;
    const ratio = hits / (due + (judged.length - hits));
    if (ratio > bestRatio) {
      bestRatio = ratio;
      best = {
        score: Math.round(ratio * PERCENT),
        habitDays: weekdays.slice(0, index + 1).sort((a, b) => a - b),
      };
    }
  });
  return best;
}

function rate(
  kept: ReadonlyMap<number, number>,
  expected: ReadonlyMap<number, number>,
  weekday: number,
): number {
  return (kept.get(weekday) ?? 0) / (expected.get(weekday) ?? 1);
}

function weekdayCounts(days: readonly string[]): ReadonlyMap<number, number> {
  const counts = new Map<number, number>();
  for (const day of days) {
    counts.set(weekdayOf(day), (counts.get(weekdayOf(day)) ?? 0) + 1);
  }
  return counts;
}

function daysBetween(from: string, to: string): readonly string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    days.push(day);
  }
  return days;
}
