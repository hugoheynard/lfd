import { addDays } from "@lfd/contracts";

import { daysBetween } from "../../../event/domain/value-objects/paris-moment.js";
import { heldDays, holdsDay, type Periods } from "../entities/recurring-periods.js";
import type { RecurringSlot } from "../entities/recurring-slots.js";

const DAYS_A_WEEK = 7;
const A_MONDAY = "2024-01-01";

/**
 * Les périodes, et toutes les combien de semaines. Elles se comptent depuis celle de
 * `startsOn`, et **continuent d'une période à l'autre** : ni le rythme ni la rotation des
 * thèmes ne repartent.
 */
export interface Cadence extends Periods {
  /** Toutes les combien de semaines, de 1 à 4. */
  readonly everyWeeks: number;
}

/** Un jour d'un créneau : deux créneaux peuvent tenir le même jour, à deux heures. */
export interface Occurrence {
  readonly slotId: string;
  readonly day: string;
}

/** Ce que l'équipe a noté sur un jour d'un créneau. Reprendre un jour ajouté ne l'enlève pas. */
export interface DayMark extends Occurrence {
  readonly added: boolean;
  readonly skipped: boolean;
  /** Le thème choisi à la main ; `null` : celui de la rotation. */
  readonly themeId: string | null;
}

export interface PlannedDay extends DayMark {
  /** L'heure de son créneau. */
  readonly startTime: string;
  /** Le thème du jour est-il choisi à la main ? Sinon il vient de la rotation. */
  readonly themeImposed: boolean;
}

export function occurrenceKey({ slotId, day }: Occurrence): string {
  return `${day} ${slotId}`;
}

/**
 * **Le calendrier d'un événement récurrent** : pour chaque créneau, les jours de la
 * cadence et les jours ajoutés, sautés compris, dans l'ordre. Pur, sans horloge.
 *
 * 🔴 La rotation compte les **pas de la cadence**, pas les dates tenues : sauter
 * un jeudi ne décale pas les thèmes suivants. Un jour ajouté prend le thème du
 * pas où il tombe ; hors des périodes, ou pris dans une exception, il n'y est plus, et
 * revient avec elles.
 */
export function plannedDays(
  cadence: Cadence,
  slots: readonly RecurringSlot[],
  marks: readonly DayMark[],
): readonly PlannedDay[] {
  return slots
    .flatMap((slot) =>
      slotDays(
        cadence,
        slot,
        marks.filter(({ slotId }) => slotId === slot.id),
      ),
    )
    .sort((a, b) => a.day.localeCompare(b.day) || a.startTime.localeCompare(b.startTime));
}

function slotDays(
  cadence: Cadence,
  { id: slotId, weekdays, startTime, rotation }: RecurringSlot,
  marks: readonly DayMark[],
): readonly PlannedDay[] {
  const marked = new Map(marks.map((mark) => [mark.day, mark]));
  const own = cadenceDays(cadence, weekdays);
  const ownSet = new Set(own);
  const added = marks
    .filter((mark) => mark.added && !ownSet.has(mark.day) && holdsDay(cadence, mark.day))
    .map(({ day }) => day);
  return [...own, ...added].map((day) => {
    const mark = marked.get(day);
    const imposed = mark?.themeId ?? null;
    return {
      slotId,
      day,
      startTime,
      added: !ownSet.has(day),
      skipped: mark?.skipped ?? false,
      themeId: imposed ?? themeOfRotation(cadence, rotation, day),
      themeImposed: imposed !== null,
    };
  });
}

/** À venir, ni sauté, ni déjà pourvu. `taken` : des clés d'occurrence. */
export function awaitsPreparation(
  planned: PlannedDay,
  taken: ReadonlySet<string>,
  today: string,
): boolean {
  return planned.day > today && !planned.skipped && !taken.has(occurrenceKey(planned));
}

/** De 1, lundi, à 7, dimanche. */
export function weekdayOf(day: string): number {
  const since = daysBetween(A_MONDAY, day) % DAYS_A_WEEK;
  return ((since + DAYS_A_WEEK) % DAYS_A_WEEK) + 1;
}

function cadenceDays(cadence: Cadence, weekdays: readonly number[]): readonly string[] {
  return heldDays(cadence).filter(
    (day) => weekdays.includes(weekdayOf(day)) && weekOf(cadence, day) % cadence.everyWeeks === 0,
  );
}

/**
 * La semaine de ce jour, comptée depuis celle de `startsOn`. Du lundi au dimanche : « une
 * semaine sur deux » tient une semaine entière, quel que soit le jour où la première période commence.
 */
function weekOf({ startsOn }: Cadence, day: string): number {
  const monday = addDays(startsOn, 1 - weekdayOf(startsOn));
  return Math.floor(daysBetween(monday, day) / DAYS_A_WEEK);
}

function themeOfRotation(
  cadence: Cadence,
  rotation: readonly string[],
  day: string,
): string | null {
  const step = Math.floor(weekOf(cadence, day) / cadence.everyWeeks);
  return rotation.length === 0 ? null : (rotation[step % rotation.length] ?? null);
}
