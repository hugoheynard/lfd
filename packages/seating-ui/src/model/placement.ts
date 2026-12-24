import type {
  SeatingBookingView,
  SeatingGuestView,
  SeatingPlanTableView,
  SeatingPlanView,
} from "@lfd/backoffice-contracts";

/** Ce qui se place ensemble : une tablée, ou une réservation seule. */
export interface PlacementUnit {
  readonly key: string;
  /** `null` : une réservation seule. */
  readonly partyId: string | null;
  readonly locked: boolean;
  /** Tous placés, mais pas côte à côte. */
  readonly scattered: boolean;
  readonly bookings: readonly SeatingBookingView[];
  readonly guestCount: number;
  readonly seatedCount: number;
  readonly tableNumbers: readonly number[];
}

/** Une table et ce qu'elle peut encore recevoir, pour les réservations qu'on place. */
export interface TableChoice {
  readonly id: string;
  readonly number: number;
  readonly seats: number;
  /** Les places déjà tenues par ces réservations comptent comme libres. */
  readonly free: number;
  /** Les parties d'une table découpée, et ce que chacune peut encore recevoir. */
  readonly sections: readonly {
    readonly number: number;
    readonly seats: number;
    readonly free: number;
  }[];
}

/** La personne assise sur une chaise. */
export interface Occupant {
  readonly guestRef: string;
  readonly name: string;
  readonly initials: string;
}

export function unitsOf(plan: SeatingPlanView): readonly PlacementUnit[] {
  const seen = new Set<string>();
  return plan.bookings.flatMap((booking) => {
    const party = plan.parties.find(({ id }) => id === booking.partyId);
    const key = party === undefined ? `booking:${booking.ref}` : `party:${party.id}`;
    if (seen.has(key)) {
      return [];
    }
    seen.add(key);
    const bookings =
      party === undefined ? [booking] : plan.bookings.filter(({ partyId }) => partyId === party.id);
    const guests = bookings.flatMap((held) => held.guests);
    return [
      {
        key,
        partyId: party?.id ?? null,
        locked: party?.locked ?? false,
        scattered: party?.scattered ?? false,
        bookings,
        guestCount: guests.length,
        seatedCount: guests.filter(({ seat }) => seat !== null).length,
        tableNumbers: tableNumbersOf(plan, guests),
      },
    ];
  });
}

export function isPlaced({ guestCount, seatedCount }: PlacementUnit): boolean {
  return seatedCount === guestCount;
}

/** Tous ses convives ont une chaise. */
export function isSeated({ guests }: SeatingBookingView): boolean {
  return guests.every(({ seat }) => seat !== null);
}

export function tableNumbersOf(
  plan: SeatingPlanView,
  guests: readonly SeatingGuestView[],
): readonly number[] {
  const ids = new Set(guests.flatMap(({ seat }) => (seat === null ? [] : [seat.tableId])));
  return plan.tables
    .filter(({ id }) => ids.has(id))
    .map(({ number }) => number)
    .sort((a, b) => a - b);
}

/** Les réservations qui bougent vraiment : une tablée verrouillée suit entière. */
export function moversOf(
  plan: SeatingPlanView,
  bookingRefs: readonly string[],
): readonly SeatingBookingView[] {
  const asked = new Set(bookingRefs);
  const lockedParties = new Set(
    plan.parties
      .filter(({ locked, bookingRefs: held }) => locked && held.some((ref) => asked.has(ref)))
      .map(({ id }) => id),
  );
  return plan.bookings.filter(
    ({ ref, partyId }) => asked.has(ref) || (partyId !== null && lockedParties.has(partyId)),
  );
}

export function tableChoicesFor(
  plan: SeatingPlanView,
  movers: readonly SeatingBookingView[],
): readonly TableChoice[] {
  const moving = new Set(movers.flatMap(({ guests }) => guests.map(({ ref }) => ref)));
  return [...plan.tables]
    .sort((a, b) => a.number - b.number)
    .map((table) => {
      const free = new Set(
        table.seatList
          .filter(({ number }) => !table.closedSeats.includes(number))
          .filter(({ guestRef }) => guestRef === null || moving.has(guestRef))
          .map(({ number }) => number),
      );
      return {
        id: table.id,
        number: table.number,
        seats: table.seats - table.closedSeats.length,
        free: free.size,
        sections: table.sections.map((seats, index) => ({
          number: index + 1,
          seats: seats.length,
          free: seats.filter((seat) => free.has(seat)).length,
        })),
      };
    });
}

/**
 * Un dépôt sur une table suffit-il ? Non quand les convives dépassent la table,
 * ou quand la tablée verrouillée est répartie : il faut alors dire toutes les
 * tables d'arrivée. Un simple manque de places se dit au serveur, qui refuse.
 */
export function needsSeveralTables(
  plan: SeatingPlanView,
  bookingRefs: readonly string[],
  tableId: string,
): boolean {
  const movers = moversOf(plan, bookingRefs);
  const guests = movers.flatMap((booking) => booking.guests);
  const table = plan.tables.find(({ id }) => id === tableId);
  const lockedOnSeveral =
    movers.some(({ partyId }) => plan.parties.find(({ id }) => id === partyId)?.locked === true) &&
    tableNumbersOf(plan, guests).length > 1;
  return (
    lockedOnSeveral ||
    (table !== undefined && guests.length > table.seats - table.closedSeats.length)
  );
}

/** Les numéros des places libres d'une table. */
export function openSeatsOf(table: SeatingPlanTableView): readonly number[] {
  return table.seatList
    .filter(({ number, guestRef }) => guestRef === null && !table.closedSeats.includes(number))
    .map(({ number }) => number);
}

/** La première place libre de cette partie ; `null` : aucune, ou table d'un seul tenant. */
export function openSeatIn(
  table: SeatingPlanTableView | undefined,
  sectionNumber: number | null,
): number | null {
  const seats = table?.sections[(sectionNumber ?? 0) - 1] ?? [];
  const open = table === undefined ? [] : openSeatsOf(table);
  return open.find((seat) => seats.includes(seat)) ?? null;
}

/** Un convive sans nom se dit par sa réservation. */
export function guestName(guest: SeatingGuestView, booking: SeatingBookingView): string {
  return guest.name ?? `invité de ${booking.name}`;
}

export function occupantsOf(plan: SeatingPlanView): ReadonlyMap<string, Occupant> {
  return new Map(
    plan.bookings.flatMap((booking) =>
      booking.guests.flatMap((guest) =>
        guest.seat === null
          ? []
          : [
              [
                seatKey(guest.seat.tableId, guest.seat.seatNumber),
                {
                  guestRef: guest.ref,
                  name: guestName(guest, booking),
                  initials: initialsOf(guest.name ?? booking.name),
                },
              ] as const,
            ],
      ),
    ),
  );
}

/** Où une réservation fête : à la table de qui est fêté, sinon à sa première table. */
export function celebrationTableOf(
  { tables }: SeatingPlanView,
  { guests }: SeatingBookingView,
  celebrated: string | null,
): string | null {
  const own = guests.find(({ ref }) => ref === celebrated)?.seat;
  const taken = new Set(guests.map(({ seat }) => seat?.tableId));
  return own?.tableId ?? tables.find(({ id }) => taken.has(id))?.id ?? null;
}

export function seatKey(tableKey: string, seatNumber: number): string {
  return `${tableKey}#${seatNumber}`;
}

/** La première et la dernière initiale : « Marie de la Tour » se lit « MT ». */
export function initialsOf(name: string): string {
  const words = name.split(/[\s'’-]+/u).filter((word) => word !== "");
  const [first] = words;
  const last = words.at(-1);
  if (first === undefined || last === undefined) {
    return "?";
  }
  const letters = words.length === 1 ? [first] : [first, last];
  return letters.map((word) => (Array.from(word)[0] ?? "").toLocaleUpperCase("fr")).join("");
}

/** Combien de convives n'auront pas de place, toutes tables confondues. */
export function missingSeats({ capacity, guestCount }: SeatingPlanView): number {
  return Math.max(guestCount - capacity, 0);
}

/** Cherche dans le nom des réservations et de leurs convives, sans accents ni casse. */
export function matches(bookings: readonly SeatingBookingView[], term: string): boolean {
  const wanted = plain(term.trim());
  return (
    wanted === "" ||
    bookings.some(
      ({ name, guests }) =>
        plain(name).includes(wanted) ||
        guests.some((guest) => guest.name !== null && plain(guest.name).includes(wanted)),
    )
  );
}

function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("fr");
}

export function counted(count: number, one: string, many: string): string {
  return `${count} ${count > 1 ? many : one}`;
}

export const guestCountLabel = (count: number): string => counted(count, "convive", "convives");
export const seatCountLabel = (count: number): string => counted(count, "place", "places");
export const tableCountLabel = (count: number): string => counted(count, "table", "tables");

export function tablesLabel(numbers: readonly number[]): string {
  return numbers.length === 1 ? `Table ${numbers[0]}` : `Tables ${numbers.join(", ")}`;
}

/** Où en est un groupe : « à placer », « 2 à placer sur 4 · Table 7 », « Table 7 ». */
export function progressLabel(
  guestCount: number,
  seatedCount: number,
  tableNumbers: readonly number[],
): string {
  if (seatedCount === 0) {
    return "à placer";
  }
  const where = tablesLabel(tableNumbers);
  return seatedCount === guestCount
    ? where
    : `${guestCount - seatedCount} à placer sur ${guestCount} · ${where}`;
}

/** Le nom d'un groupe : sa réservation, ou « Tablée de Dupont, Martin ». */
export function unitName({ partyId, bookings }: PlacementUnit): string {
  const names = bookings.map(({ name }) => name).join(", ");
  return partyId === null ? names : `Tablée de ${names}`;
}
