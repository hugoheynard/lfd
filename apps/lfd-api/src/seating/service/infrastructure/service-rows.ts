import type {
  SeatingBookingCelebration as CelebrationRow,
  SeatingGuestAllergies as AllergiesRow,
} from "../../../platform/database/client/client.js";
import { CorruptedRecordError, isJsonRecord } from "../../../platform/database/json-columns.js";
import {
  BookingCelebration,
  type CelebrationKind,
} from "../domain/entities/booking-celebration.js";
import { GuestAllergies, type GivenAnswer } from "../domain/entities/guest-allergies.js";
import type { AllergyChoice, AllergyChoiceKind } from "../domain/value-objects/allergy-menu.js";

const ANSWERS: readonly GivenAnswer[] = ["none", "declared"];
const CHOICE_KINDS: readonly AllergyChoiceKind[] = ["category", "entry"];
const CELEBRATION_KINDS: readonly CelebrationKind[] = ["birthday", "wedding", "other"];

/** 🔴 Une ligne illisible se nomme par sa colonne, jamais par sa valeur. */
export function toGuestAllergies(row: AllergiesRow): GuestAllergies {
  return GuestAllergies.rehydrate({
    subject: { type: row.subjectType, id: row.subjectId },
    guestRef: row.guestRef,
    personRev: row.personRev,
    answer: oneOf(ANSWERS, row.answer, "seating.guest_allergies.answer"),
    choices: toChoices(row.choices),
    note: row.note,
    consentVersion: row.consentVersion,
    answeredAt: row.answeredAt,
  });
}

/** Ce qu'un geste écrit ; le sujet et le convive sont dans la clé. */
export function allergiesColumns(answer: GuestAllergies) {
  const { personRev, choices, note, consentVersion, answeredAt, ...rest } = answer.toPersistence();
  return {
    personRev,
    answer: rest.answer,
    choices: choices.map(({ kind, key, label }) => ({ kind, key, label })),
    note,
    consentVersion,
    answeredAt,
  };
}

export function toCelebration(row: CelebrationRow): BookingCelebration {
  return BookingCelebration.rehydrate({
    subject: { type: row.subjectType, id: row.subjectId },
    bookingRef: row.bookingRef,
    kind: oneOf(CELEBRATION_KINDS, row.kind, "seating.booking_celebration.kind"),
    note: row.note,
    guestRef: row.guestRef,
    personRev: row.personRev,
    surprise: row.surprise,
  });
}

export function celebrationColumns(celebration: BookingCelebration) {
  const { kind, note, guestRef, personRev, surprise } = celebration.toPersistence();
  return { kind, note, guestRef, personRev, surprise };
}

function toChoices(value: unknown): readonly AllergyChoice[] {
  const field = "seating.guest_allergies.choices";
  if (!Array.isArray(value)) {
    throw new CorruptedRecordError(field);
  }
  return value.map((entry: unknown) => {
    if (
      !isJsonRecord(entry) ||
      typeof entry["key"] !== "string" ||
      typeof entry["label"] !== "string"
    ) {
      throw new CorruptedRecordError(field);
    }
    return {
      kind: oneOf(CHOICE_KINDS, entry["kind"], field),
      key: entry["key"],
      label: entry["label"],
    };
  });
}

function oneOf<T extends string>(values: readonly T[], value: unknown, field: string): T {
  const found = values.find((candidate) => candidate === value);
  if (found === undefined) {
    throw new CorruptedRecordError(field);
  }
  return found;
}
