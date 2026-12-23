import type {
  SeatingAllergiesView,
  SeatingAllergyTotalView,
  SeatingCelebrationView,
  SeatingServiceGuestView,
  SeatingServiceSheetView,
} from "@lfd/backoffice-contracts";

import type { RosterBooking, RosterGuest } from "../../plan/domain/entities/guest-roster.js";
import type { SeatingPlan } from "../../plan/domain/entities/seating-plan.js";
import type { BookingCelebration } from "../domain/entities/booking-celebration.js";
import type { GuestAllergies } from "../domain/entities/guest-allergies.js";
import { sheetFingerprint } from "./sheet-fingerprint.js";

export interface SheetSources {
  readonly label: string;
  readonly plan: SeatingPlan;
  readonly celebrations: readonly BookingCelebration[];
  /** `null` : la personne n'a pas le droit de les lire, et la vue ne les porte pas. */
  readonly allergies: readonly GuestAllergies[] | null;
}

const UNANSWERED: SeatingAllergiesView = {
  answer: "unanswered",
  choices: [],
  note: "",
  answeredAt: null,
};

/** Un convive ou une célébration, et la table où il se lit ; `null` : pas encore placé. */
interface Located<T> {
  readonly tableId: string | null;
  readonly view: T;
}

/** Table par table, ce que la salle et la cuisine doivent savoir. */
export function serviceSheetView(sources: SheetSources, readAt: Date): SeatingServiceSheetView {
  const { label, plan, allergies } = sources;
  const guests = plan.roster.bookings.flatMap((booking) =>
    booking.guests.map((guest) => locatedGuest(plan, booking, guest, allergies)),
  );
  const celebrations = celebrationsOf(plan, sources.celebrations);
  const at = <T>(located: readonly Located<T>[], tableId: string | null): readonly T[] =>
    located.filter((one) => one.tableId === tableId).map(({ view }) => view);
  const answers = guests.flatMap(({ view }) => view.allergies ?? []);
  const sheet = {
    label,
    servesMeal: plan.toPersistence().servesMeal,
    allergiesVisible: allergies !== null,
    tables: plan.tables.map(({ id, number }) => ({
      tableId: id,
      number,
      guests: [...at(guests, id)].sort((a, b) => (a.seatNumber ?? 0) - (b.seatNumber ?? 0)),
      celebrations: at(celebrations, id),
    })),
    unseated: at(guests, null),
    unseatedCelebrations: at(celebrations, null),
    totals: totalsOf(answers),
    unansweredCount:
      allergies === null ? null : answers.filter(({ answer }) => answer === "unanswered").length,
  };
  return { ...sheet, readAt: readAt.toISOString(), fingerprint: sheetFingerprint(sheet) };
}

function locatedGuest(
  plan: SeatingPlan,
  booking: RosterBooking,
  guest: RosterGuest,
  allergies: readonly GuestAllergies[] | null,
): Located<SeatingServiceGuestView> {
  const seat = plan.seatOf(guest.ref);
  return {
    tableId: seat?.tableId ?? null,
    view: {
      ref: guest.ref,
      name: guest.name,
      bookingRef: booking.ref,
      bookingName: booking.name,
      seatNumber: seat?.seatNumber ?? null,
      ...(allergies === null ? {} : { allergies: answerOf(guest, allergies) }),
    },
  };
}

/** La réponse d'une AUTRE personne, qui avait cette place avant, ne se montre jamais. */
function answerOf(guest: RosterGuest, answers: readonly GuestAllergies[]): SeatingAllergiesView {
  const found = answers.find((answer) => answer.isOf(guest));
  if (found === undefined) {
    return UNANSWERED;
  }
  const { answer, choices, note, answeredAt } = found.toPersistence();
  return { answer, choices, note, answeredAt: answeredAt.toISOString() };
}

/**
 * Chaque célébration paraît une seule fois : à la table du fêté, sinon à la
 * première table où sa réservation est assise.
 */
function celebrationsOf(
  plan: SeatingPlan,
  celebrations: readonly BookingCelebration[],
): readonly Located<SeatingCelebrationView>[] {
  const byBooking = new Map(celebrations.map((one) => [one.bookingRef, one]));
  return plan.roster.bookings.flatMap((booking) => {
    const celebration = byBooking.get(booking.ref);
    if (celebration === undefined) {
      return [];
    }
    const { kind, note, surprise } = celebration.toPersistence();
    const guestRef = celebration.celebratedIn(booking);
    return [
      {
        tableId: tableOf(plan, booking, guestRef),
        view: {
          bookingRef: booking.ref,
          bookingName: booking.name,
          kind,
          note,
          guestRef,
          guestName: booking.guests.find(({ ref }) => ref === guestRef)?.name ?? null,
          surprise,
        },
      },
    ];
  });
}

function tableOf(
  plan: SeatingPlan,
  booking: RosterBooking,
  celebrated: string | null,
): string | null {
  const own = celebrated === null ? null : plan.seatOf(celebrated);
  if (own !== null) {
    return own.tableId;
  }
  const taken = new Set(booking.guests.map(({ ref }) => plan.seatOf(ref)?.tableId));
  return plan.tables.find(({ id }) => taken.has(id))?.id ?? null;
}

/** Un convive compte une fois par libellé : cocher la famille et l'allergène du même nom n'en fait pas deux. */
function totalsOf(answers: readonly SeatingAllergiesView[]): readonly SeatingAllergyTotalView[] {
  const counts = new Map<string, number>();
  for (const { choices } of answers) {
    for (const label of new Set(choices.map((choice) => choice.label))) {
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([label, guestCount]) => ({ label, guestCount }))
    .sort((a, b) => b.guestCount - a.guestCount || a.label.localeCompare(b.label, "fr"));
}
