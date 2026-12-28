import type {
  SeatingBookingView,
  SeatingPartyRequestView,
  SeatingPlanView,
} from "@lfd/backoffice-contracts";

import { counted, isSeated, moversOf, tableChoicesFor } from "./placement";

const AND = new Intl.ListFormat("fr", { type: "conjunction" });

/** « Dupont et Martin ». */
export function namesLabel(names: readonly string[]): string {
  return AND.format(names);
}

/** « 2 personnes veulent rejoindre la table 4 », ou la réservation si elle attend sa place. */
export function requestLabel(request: SeatingPartyRequestView): string {
  const who = counted(request.guestCount, "personne veut", "personnes veulent");
  return `${who} rejoindre ${targetLabel(request)}`;
}

function targetLabel({ targetBookingName, targetTableNumbers }: SeatingPartyRequestView): string {
  const numbers = targetTableNumbers.map(String);
  switch (numbers.length) {
    case 0:
      return `la réservation ${targetBookingName}`;
    case 1:
      return `la table ${numbers[0]}`;
    default:
      return `les tables ${AND.format(numbers)}`;
  }
}

/** Qui reste à placer une fois la demande acceptée, et les tables à proposer d'abord. */
export interface RequestFollowUp {
  readonly bookingRefs: readonly string[];
  /** Tous ceux qui bougeront : une tablée verrouillée suit entière. */
  readonly names: readonly string[];
  /** Tous assis, mais loin de la tablée rejointe : on déplace, on ne place pas. */
  readonly moves: boolean;
  readonly preselected: readonly string[];
}

/** `null` : les deux réservations ne sont pas réunies, ou sont déjà à la même table. */
export function followUpOf(
  plan: SeatingPlanView,
  request: SeatingPartyRequestView,
): RequestFollowUp | null {
  const asker = plan.bookings.find(({ ref }) => ref === request.bookingRef);
  const target = plan.bookings.find(({ ref }) => ref === request.targetBookingRef);
  if (asker === undefined || target === undefined || !areGathered(asker, target)) {
    return null;
  }
  const joined = plan.tables
    .filter(({ number }) => request.targetTableNumbers.includes(number))
    .map(({ id }) => id);
  const waiting = [asker, target].filter((booking) => !isSeated(booking));
  const moves = waiting.length === 0;
  const joinedTables = new Set([...joined, ...tableIdsOf(target)]);
  if (moves && tableIdsOf(asker).some((id) => joinedTables.has(id))) {
    return null;
  }
  const wanted = new Set([...joinedTables, ...(moves ? [] : tableIdsOf(asker))]);
  const bookingRefs = (moves ? [asker] : waiting).map(({ ref }) => ref);
  const movers = moversOf(plan, bookingRefs);
  return {
    bookingRefs,
    names: movers.map(({ name }) => name),
    moves,
    preselected: tableChoicesFor(plan, movers)
      .filter(({ id, free }) => wanted.has(id) && free > 0)
      .map(({ id }) => id),
  };
}

function areGathered(a: SeatingBookingView, b: SeatingBookingView): boolean {
  return a.partyId !== null && a.partyId === b.partyId;
}

function tableIdsOf({ guests }: SeatingBookingView): readonly string[] {
  return guests.flatMap(({ seat }) => (seat === null ? [] : [seat.tableId]));
}
