import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

const MAX_LISTED = 10;

/** « 7 », « 7 et 8 », « 7, 8 et 9 ». */
function joined(parts: readonly string[]): string {
  const last = parts.at(-1) ?? "";
  return parts.length < 2 ? last : `${parts.slice(0, -1).join(", ")} et ${last}`;
}

function people(names: readonly string[]): string {
  const hidden = names.length - MAX_LISTED;
  return hidden <= 0
    ? joined(names)
    : joined([...names.slice(0, MAX_LISTED), `${String(hidden)} de plus`]);
}

function atTables(numbers: readonly number[]): string {
  const listed = joined(numbers.map(String));
  return numbers.length === 1 ? `à la table ${listed}` : `aux tables ${listed}`;
}

export class SeatingPlanNotOpenError extends ResourceNotFoundError {
  constructor() {
    super(
      "seating.plan.not_open",
      "Cette soirée n'a pas encore de plan de table : ouvrez-le d'abord.",
    );
  }
}

export class SeatingPlanAlreadyOpenError extends BusinessError {
  constructor() {
    super(
      "seating.plan.already_open",
      "Cette soirée a déjà un plan de table : rechargez la page pour le voir.",
    );
  }
}

/**
 * Un plan neuf condamnerait l'ancien : ses places, ses codes et ses réponses ne se
 * reprennent qu'à l'ouverture.
 */
export class RescheduledPlanToCarryError extends BusinessError {
  constructor() {
    super(
      "seating.plan.rescheduled_to_carry",
      "Cette soirée en remplace une qui avait déjà son plan de table : reprenez-le, puis changez ce qu'il faut.",
    );
  }
}

export class UnknownSeatedCategoryError extends DomainError {
  constructor() {
    super(
      "seating.plan.category_unknown",
      "Un des tarifs choisis n'est pas de cette soirée : rechargez la page, puis choisissez à nouveau.",
    );
  }
}

export class InvalidGuestDeadlineError extends DomainError {
  constructor(max: number) {
    super(
      "seating.plan.deadline_invalid",
      `La date limite des clients va de 0 à ${String(max)} heures avant le début.`,
    );
  }
}

export class SeatingTableNotFoundError extends ResourceNotFoundError {
  constructor() {
    super("seating.table.not_found", "Cette table n'est plus dans le plan : rechargez-le.");
  }
}

export class SeatingPartyNotFoundError extends ResourceNotFoundError {
  constructor() {
    super("seating.party.not_found", "Cette tablée n'existe plus : rechargez le plan.");
  }
}

export class BookingNotSeatedHereError extends ResourceNotFoundError {
  constructor() {
    super(
      "seating.booking.not_found",
      "Une des réservations n'est plus à placer : elle est annulée, ou aucun de ses billets n'est à table. Rechargez le plan.",
    );
  }
}

export class GuestNotSeatedHereError extends ResourceNotFoundError {
  constructor() {
    super(
      "seating.guest.not_found",
      "Ce convive n'est plus à placer : son billet est annulé, ou son tarif n'est pas à table. Rechargez le plan.",
    );
  }
}

export class NotEnoughSeatsError extends BusinessError {
  /** @param section la partie visée, « B » ; `null` : la table entière. */
  constructor(missing: number, tables: readonly number[], section: string | null = null) {
    const where = `${section === null ? "" : `dans la partie ${section}, `}${atTables(tables)}`;
    super(
      "seating.plan.not_enough_seats",
      `Il manque ${String(missing)} ${missing === 1 ? "place" : "places"} ${where}.`,
    );
  }
}

export class SeatTakenError extends BusinessError {
  constructor(seatNumber: number, table: number, occupant: string) {
    super(
      "seating.seat.taken",
      `La place ${String(seatNumber)} de la table ${String(table)} est prise par ${occupant}.`,
    );
  }
}

export class ClosedSeatError extends BusinessError {
  constructor(seatNumber: number, table: number) {
    super(
      "seating.seat.closed",
      `La place ${String(seatNumber)} de la table ${String(table)} est désactivée : choisissez-en une autre, ou réactivez-la dans « Arranger les tables ».`,
    );
  }
}

export class UnknownSectionError extends DomainError {
  constructor() {
    super(
      "seating.section.unknown",
      "Cette table n'est plus découpée ainsi : rechargez le plan, puis choisissez la partie à nouveau.",
    );
  }
}

export class UnknownSeatError extends DomainError {
  constructor(table: number, seats: number) {
    super(
      "seating.seat.unknown",
      `La table ${String(table)} a ${String(seats)} ${seats === 1 ? "place" : "places"} : choisissez-en une.`,
    );
  }
}

export class LockedPartyError extends BusinessError {
  constructor(guest: string) {
    super(
      "seating.party.locked",
      `${guest} fait partie d'une tablée verrouillée : déverrouillez-la d'abord, ou déplacez-la entière.`,
    );
  }
}

/** Les convives à déplacer avant de réduire ou de retirer la table. */
export class TableOccupiedError extends BusinessError {
  constructor(table: number, guests: readonly string[]) {
    super(
      "seating.table.occupied",
      `La table ${String(table)} est occupée. Déplacez d'abord : ${people(guests)}.`,
    );
  }
}

export class PartyTooSmallError extends DomainError {
  constructor() {
    super("seating.party.too_small", "Une tablée réunit au moins deux réservations.");
  }
}
