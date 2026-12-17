import { addDays } from "@lfd/contracts";

import { daysBetween } from "../../../event/domain/value-objects/paris-moment.js";

const DAYS_A_WEEK = 7;

/** Ce que le calendrier lit d'un rendez-vous ; son jour de semaine est celui de `startsOn`. */
export interface Cadence {
  readonly startsOn: string;
  readonly endsOn: string;
  /** Toutes les combien de semaines, de 1 à 4. */
  readonly everyWeeks: number;
}

/** Ce que l'équipe a noté sur un jour. Reprendre un jour ajouté ne l'enlève pas. */
export interface DayMark {
  readonly day: string;
  readonly added: boolean;
  readonly skipped: boolean;
  /** Le thème choisi à la main ; `null` : celui de la rotation. */
  readonly themeId: string | null;
}

export interface PlannedDay extends DayMark {
  /** Le thème du jour est-il choisi à la main ? Sinon il vient de la rotation. */
  readonly themeImposed: boolean;
}

/**
 * **Le calendrier d'un rendez-vous** : les jours de la cadence et les jours
 * ajoutés, sautés compris, dans l'ordre. Pur, sans horloge.
 *
 * 🔴 La rotation compte les **pas de la cadence**, pas les dates tenues : sauter
 * un jeudi ne décale pas les thèmes suivants. Un jour ajouté prend le thème du
 * pas où il tombe ; hors de la période, il n'y est plus, et revient avec elle.
 */
export function plannedDays(
  cadence: Cadence,
  rotation: readonly string[],
  marks: readonly DayMark[],
): readonly PlannedDay[] {
  const marked = new Map(marks.map((mark) => [mark.day, mark]));
  const own = cadenceDays(cadence);
  const ownSet = new Set(own);
  const added = marks
    .filter((mark) => mark.added && !ownSet.has(mark.day) && inPeriod(cadence, mark.day))
    .map(({ day }) => day);
  return [...own, ...added].sort().map((day) => {
    const mark = marked.get(day);
    const imposed = mark?.themeId ?? null;
    return {
      day,
      added: !ownSet.has(day),
      skipped: mark?.skipped ?? false,
      themeId: imposed ?? themeOfRotation(cadence, rotation, day),
      themeImposed: imposed !== null,
    };
  });
}

/** À venir, ni sauté, ni déjà pourvu. */
export function awaitsPreparation(
  { day, skipped }: PlannedDay,
  taken: ReadonlySet<string>,
  today: string,
): boolean {
  return day > today && !skipped && !taken.has(day);
}

function inPeriod({ startsOn, endsOn }: Cadence, day: string): boolean {
  return day >= startsOn && day <= endsOn;
}

function cadenceDays({ startsOn, endsOn, everyWeeks }: Cadence): readonly string[] {
  const days: string[] = [];
  for (let day = startsOn; day <= endsOn; day = addDays(day, everyWeeks * DAYS_A_WEEK)) {
    days.push(day);
  }
  return days;
}

function themeOfRotation(
  { startsOn, everyWeeks }: Cadence,
  rotation: readonly string[],
  day: string,
): string | null {
  const step = Math.floor(daysBetween(startsOn, day) / (everyWeeks * DAYS_A_WEEK));
  return rotation.length === 0 ? null : (rotation[step % rotation.length] ?? null);
}
