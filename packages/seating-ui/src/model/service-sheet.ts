import type {
  SeatingCelebrationKind,
  SeatingCelebrationView,
  SeatingServiceGuestView,
  SeatingServiceSheetView,
  SeatingServiceTableView,
} from "@lfd/backoffice-contracts";

import { counted, guestCountLabel } from "./placement";

/** Ce que la fiche montre pour un convive. Quatre cas, jamais confondus. */
export type AllergyReading =
  | { readonly kind: "restricted" }
  | { readonly kind: "unanswered" }
  | { readonly kind: "none" }
  | { readonly kind: "declared"; readonly labels: readonly string[]; readonly note: string };

/**
 * Le champ absent se lit AVANT tout le reste : qui n'a pas le droit de lire ne
 * doit croire ni qu'il n'y en a pas, ni que personne n'a répondu.
 */
export function allergyReadingOf({ allergies }: SeatingServiceGuestView): AllergyReading {
  if (allergies === undefined) {
    return { kind: "restricted" };
  }
  switch (allergies.answer) {
    case "none":
      return { kind: "none" };
    case "declared":
      return {
        kind: "declared",
        labels: allergies.choices.map(({ label }) => label),
        note: allergies.note.trim(),
      };
    case "unanswered":
      return { kind: "unanswered" };
  }
}

export const CELEBRATION_LABELS: Readonly<Record<SeatingCelebrationKind, string>> = {
  birthday: "Anniversaire",
  wedding: "Mariage",
  other: "Autre occasion",
};

/** La pastille : « Anniversaire », « Mariage, surprise ». */
export function celebrationBadge({ kind, surprise }: SeatingCelebrationView): string {
  return surprise ? `${CELEBRATION_LABELS[kind]}, surprise` : CELEBRATION_LABELS[kind];
}

/** Un convive sans nom se dit par sa réservation. */
export function serviceGuestName({ name, bookingName }: SeatingServiceGuestView): string {
  return name ?? `invité de ${bookingName}`;
}

/** « La Fruitière · 4 convives » : l'espace d'abord, c'est là qu'on porte l'assiette. */
export function tableSubtitle({ spaceName, guests }: SeatingServiceTableView): string {
  const held = guests.length === 0 ? "Personne." : guestCountLabel(guests.length);
  return spaceName === null ? held : `${spaceName} · ${held}`;
}

export function guestsOf({
  tables,
  unseated,
}: SeatingServiceSheetView): readonly SeatingServiceGuestView[] {
  return [...tables.flatMap(({ guests }) => guests), ...unseated];
}

export function celebrationsOf(sheet: SeatingServiceSheetView): readonly SeatingCelebrationView[] {
  return [
    ...sheet.tables.flatMap(({ celebrations }) => celebrations),
    ...sheet.unseatedCelebrations,
  ];
}

/** Une personne à fêter, telle qu'on la reconnaît dans une liste. */
export interface CelebratedChoice {
  readonly ref: string;
  readonly label: string;
}

/** Une réservation de la fiche, avec ce qu'elle fête. */
export interface CelebratingBooking {
  readonly ref: string;
  readonly name: string;
  readonly guests: readonly CelebratedChoice[];
  readonly celebration: SeatingCelebrationView | null;
}

export function celebratingBookingsOf(
  sheet: SeatingServiceSheetView,
): readonly CelebratingBooking[] {
  const celebrations = new Map(celebrationsOf(sheet).map((held) => [held.bookingRef, held]));
  const spots = new Map(
    sheet.tables.flatMap(({ number, guests }) => guests.map(({ ref }) => [ref, number] as const)),
  );
  const names = new Map(guestsOf(sheet).map((guest) => [guest.bookingRef, guest.bookingName]));
  return [...names]
    .map(([ref, name]) => ({
      ref,
      name,
      guests: guestsOf(sheet)
        .filter(({ bookingRef }) => bookingRef === ref)
        .map((guest) => ({ ref: guest.ref, label: choiceLabel(guest, spots.get(guest.ref)) })),
      celebration: celebrations.get(ref) ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/** Trois « invité de Dupont » ne se distinguent que par leur place. */
function choiceLabel(guest: SeatingServiceGuestView, table: number | undefined): string {
  const name = serviceGuestName(guest);
  return table === undefined || guest.seatNumber === null
    ? name
    : `${name} (table ${table}, place ${guest.seatNumber})`;
}

/** Ce que les totaux ne comptent pas : une allergie écrite à la main, hors de la liste. */
export function offListCount(sheet: SeatingServiceSheetView): number {
  return guestsOf(sheet).filter((guest) => {
    const reading = allergyReadingOf(guest);
    return reading.kind === "declared" && reading.note !== "";
  }).length;
}

/** Sans repas, on ne relance personne : le compte reste, le geste disparaît. */
export function unansweredLabel(count: number, servesMeal: boolean): string {
  const label = counted(count, "convive n’a pas répondu", "convives n’ont pas répondu");
  return servesMeal ? `${label} : à relancer.` : `${label}.`;
}

const CLOCK = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  hour: "2-digit",
  minute: "2-digit",
});
const DAY = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** « 19 h 42 », « 8 h 05 », à l'heure de Paris quel que soit l'appareil. */
export function clockLabel(iso: string): string {
  return CLOCK.format(new Date(iso)).replace(/^0?(\d+):/, "$1 h ");
}

/** « jeudi 14 mai 2026 à 19 h 42 ». */
export function readingLabel(iso: string): string {
  return `${DAY.format(new Date(iso))} à ${clockLabel(iso)}`;
}
