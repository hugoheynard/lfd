import { minutesOfDay } from "@lfd/contracts";

import { assertSessionNumbers } from "../../../event/domain/entities/session-list.js";
import {
  optionalText,
  sameText,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";
import { InvalidRecurringSettingsError, UnknownSlotError } from "../errors/recurring-errors.js";

import {
  checkedLook,
  NO_LOOK,
  type RecurringLook,
  type RecurringLookInput,
} from "./recurring-look.js";

interface SlotTimes {
  /** De 1, lundi, à 7, dimanche. */
  readonly weekdays: readonly number[];
  readonly startTime: string;
  readonly durationMinutes: number;
  readonly doorsMinutesBefore: number;
  readonly capacity: number;
}

export interface SlotInput extends SlotTimes, RecurringLookInput {
  /** Absent : un créneau neuf. */
  readonly id?: string | undefined;
  /** `null` ou vide : celui de l'événement récurrent ; absent : celui en place. */
  readonly title?: LocalizedInput | null | undefined;
}

/**
 * **Un créneau** : des jours de la semaine à une même heure, avec sa jauge, la rotation de
 * ses thèmes et, s'il en a, son titre, son affiche et son texte (`creneaux.md`). Il garde son identifiant à travers
 * les changements : ses dates et ses jours notés le citent.
 */
export interface RecurringSlot extends SlotTimes, RecurringLook {
  readonly id: string;
  /** Le titre de ses dates ; `null` : celui de l'événement récurrent. */
  readonly title: LocalizedText | null;
  readonly rotation: readonly string[];
}

const MAX_SLOTS = 12;
const DAYS_A_WEEK = 7;
const MINUTES_A_DAY = 24 * 60;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/u;
const WEEKDAYS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"] as const;

/**
 * @param rotations celle de chaque créneau envoyé, dans le même ordre.
 * @throws {InvalidRecurringSettingsError} un créneau impossible, ou deux qui se chevauchent.
 * @throws {UnknownSlotError} un identifiant que l'événement récurrent n'a pas.
 */
export function checkedSlots(
  inputs: readonly SlotInput[],
  rotations: readonly (readonly string[])[],
  held: readonly RecurringSlot[],
  nextId: () => string,
): readonly RecurringSlot[] {
  if (inputs.length === 0 || inputs.length > MAX_SLOTS) {
    throw new InvalidRecurringSettingsError(
      `Un événement récurrent a de 1 à ${String(MAX_SLOTS)} créneaux.`,
    );
  }
  const left = new Map(held.map((slot) => [slot.id, slot]));
  const slots = inputs.map((input, i) => {
    const was = input.id === undefined ? undefined : left.get(input.id);
    if (input.id !== undefined && !left.delete(input.id)) {
      throw new UnknownSlotError();
    }
    const { startTime, durationMinutes, doorsMinutesBefore, capacity } = input;
    const weekdays = checkedWeekdays(input.weekdays);
    if (!TIME.test(startTime) || minutesOfDay(startTime) >= MINUTES_A_DAY) {
      throw new InvalidRecurringSettingsError("L'heure de début s'écrit HH:MM, par exemple 18:00.");
    }
    assertSessionNumbers(input, `Créneau de ${startTime}`);
    const times = { weekdays, startTime, durationMinutes, doorsMinutesBefore, capacity };
    return {
      id: input.id ?? nextId(),
      ...times,
      title:
        input.title === undefined
          ? (was?.title ?? null)
          : optionalText("titre du créneau", input.title),
      ...checkedLook(input, was ?? NO_LOOK),
      rotation: rotations[i] ?? [],
    };
  });
  assertApart(slots);
  return slots;
}

/** « Folie Pump : lun 09:30, 45 min, portes 10 min avant, 30 places, affiche propre ». */
export function saySlot({ weekdays, title, posterUrl, ...slot }: RecurringSlot): string {
  const name = title === null ? "" : `${title.fr} : `;
  const poster = posterUrl === null ? "" : ", affiche propre";
  return `${name}${sayWeekdays(weekdays)} ${slot.startTime}, ${String(slot.durationMinutes)} min, portes ${String(slot.doorsMinutesBefore)} min avant, ${String(slot.capacity)} places${poster}`;
}

/** Ce que ses dates recopient a-t-il changé ? Ses jours et ses thèmes n'en sont pas. */
export function copiesTheSame(a: RecurringSlot, b: RecurringSlot): boolean {
  return (
    a.startTime === b.startTime &&
    a.durationMinutes === b.durationMinutes &&
    a.doorsMinutesBefore === b.doorsMinutesBefore &&
    a.capacity === b.capacity &&
    a.posterUrl === b.posterUrl &&
    sameText(a.title, b.title) &&
    sameText(a.text, b.text)
  );
}

function checkedWeekdays(weekdays: readonly number[]): readonly number[] {
  const days = [...new Set(weekdays)].sort((a, b) => a - b);
  if (days.length === 0 || days.some((day) => !isWeekday(day))) {
    throw new InvalidRecurringSettingsError(
      "Choisissez au moins un jour de la semaine par créneau.",
    );
  }
  return days;
}

/** Deux créneaux au même instant seraient deux fois le même cours. */
function assertApart(slots: readonly RecurringSlot[]): void {
  const taken = new Set<string>();
  for (const { weekdays, startTime } of slots) {
    for (const weekday of weekdays) {
      const at = `${sayWeekdays([weekday])} ${startTime}`;
      if (taken.has(at)) {
        throw new InvalidRecurringSettingsError(
          `Deux créneaux tombent au même moment (${at}) : retirez ce jour de l'un des deux.`,
        );
      }
      taken.add(at);
    }
  }
}

function sayWeekdays(weekdays: readonly number[]): string {
  return weekdays.map((day) => WEEKDAYS[day - 1] ?? "?").join(", ");
}

function isWeekday(day: number): boolean {
  return Number.isInteger(day) && day >= 1 && day <= DAYS_A_WEEK;
}
