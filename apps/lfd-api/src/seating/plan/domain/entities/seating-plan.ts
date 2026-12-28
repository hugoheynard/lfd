import type { SeatingBooking, SeatingRef } from "../../../channels/subjects/index.js";
import {
  areOnFloor,
  assertTableSet,
  sameLayout,
  sameTables,
  type Floor,
  type TableLayout,
} from "../../../shared/domain/table-layout.js";
import {
  LockedPartyError,
  NotEnoughSeatsError,
  SeatingTableNotFoundError,
  UnknownSectionError,
} from "../errors/plan-errors.js";
import { SeatingSetupNotFoundError } from "../../../setup/domain/errors/setup-errors.js";
import { BareSpaceError, SetupOutsideSpaceError } from "../errors/space-errors.js";
import { areOpenNeighbours, openSeats } from "../services/adjacent-seats.js";
import {
  fillTables,
  missingSeats,
  type FillableTable,
  type SeatPosition,
} from "../services/fill-tables.js";
import { numberedBeside } from "../services/table-numbers.js";
import { onlySection, sectionName, shareSection } from "../services/table-sections.js";
import { GuestRoster } from "./guest-roster.js";
import {
  PlanFloor,
  shifted,
  type PlanPoint,
  type PlanSpace,
  type SpaceToPlace,
} from "./plan-floor.js";
import { PartyBook, type Party } from "./party-book.js";
import {
  checkedSettings,
  DEFAULT_GUEST_DEADLINE_HOURS,
  sameSettings,
  type PlanSettings,
} from "./plan-settings.js";
import type {
  OpeningPlan,
  Placement,
  PlanSnapshot,
  PlanTable,
  SetupCopy,
  SpaceTables,
} from "./plan-snapshot.js";
import { SeatBook, type GuestLabel } from "./seat-book.js";

export type { OpeningPlan, Placement, PlanSnapshot, PlanTable } from "./plan-snapshot.js";

/**
 * **Le plan d'un sujet** — tables, places et tablées, une seule racine
 * (`documentation/folie-event/plan-de-table.md`, § 10).
 *
 * Relu, il ne garde que les vivants : un billet annulé a quitté sa chaise avant
 * le premier geste, quel que soit le chemin de son annulation. Une tablée
 * verrouillée bouge entière ou pas du tout. Chaque geste qui change quelque
 * chose avance `version` ; celui qui ne change rien le dit (`null`, `false`).
 */
export class SeatingPlan {
  private guests: GuestRoster;
  private readonly label: GuestLabel = (ref) => this.guests.guest(ref).label;

  private constructor(
    readonly subject: SeatingRef,
    private currentFloor: PlanFloor,
    private currentSettings: PlanSettings,
    private readonly tablesById: Map<string, PlanTable>,
    private readonly seats: SeatBook,
    private readonly parties: PartyBook,
    private currentVersion: number,
    private readonly live: readonly SeatingBooking[],
  ) {
    this.guests = this.dropGone();
  }

  /** Un plan neuf : la copie d'une salle, ou une salle vide. */
  static open(opening: OpeningPlan, categoryIds: readonly string[]): SeatingPlan {
    const floor = PlanFloor.of(opening.space);
    assertTableSet(opening.tables);
    const settings = checkedSettings(
      {
        seatedCategoryIds: opening.seatedCategoryIds,
        servesMeal: false,
        guestDeadlineHours: DEFAULT_GUEST_DEADLINE_HOURS,
      },
      new Set(categoryIds),
    );
    const tables = opening.tables.map(
      (table) => [table.id, { id: table.id, ...floor.checked(table) }] as const,
    );
    return new SeatingPlan(
      opening.subject,
      floor,
      settings,
      new Map(tables),
      new SeatBook([]),
      new PartyBook([]),
      1,
      [],
    );
  }

  /** @param live les réservations vivantes, lues APRÈS le verrou de la ligne quand on écrit. */
  static rehydrate(row: PlanSnapshot, live: readonly SeatingBooking[]): SeatingPlan {
    const { seatedCategoryIds, servesMeal, guestDeadlineHours } = row;
    return new SeatingPlan(
      row.subject,
      PlanFloor.rehydrate(row.spaces),
      { seatedCategoryIds, servesMeal, guestDeadlineHours },
      new Map(row.tables.map((table) => [table.id, table])),
      new SeatBook(row.assignments),
      new PartyBook(row.parties),
      row.version,
      live,
    );
  }

  get floor(): PlanFloor {
    return this.currentFloor;
  }

  get roster(): GuestRoster {
    return this.guests;
  }

  /** Dans l'ordre des numéros. */
  get tables(): readonly PlanTable[] {
    return byNumber([...this.tablesById.values()]);
  }

  /** `null` : pas encore placé. */
  seatOf(guestRef: string): SeatPosition | null {
    return this.seats.of(guestRef);
  }

  partyOf(bookingRef: string): Party | null {
    return this.parties.of(bookingRef);
  }

  /** Tous placés, mais pas côte à côte à une même table. */
  isScattered(party: Party): boolean {
    const placed = this.guests.guestsOf(party.bookingRefs).map(({ ref }) => this.seatOf(ref));
    const positions = placed.filter((position) => position !== null);
    const [first] = positions;
    if (first === undefined || positions.length < placed.length) {
      return false;
    }
    if (positions.some(({ tableId }) => tableId !== first.tableId)) {
      return true;
    }
    const chosen = new Set(positions.map(({ seatNumber }) => seatNumber));
    const { seats, sections, closedSeats } = this.table(first.tableId);
    const open = openSeats(seats, closedSeats);
    return !areOpenNeighbours(open, chosen) && !shareSection(sections, chosen);
  }

  /**
   * Quelles catégories s'assoient, si l'on sert un repas, la date limite des
   * clients. Une catégorie qui ne s'assoit plus rend ses places.
   */
  configure(settings: PlanSettings, categoryIds: readonly string[]): boolean {
    const known = new Set([...categoryIds, ...this.currentSettings.seatedCategoryIds]);
    const next = checkedSettings(settings, known);
    if (sameSettings(next, this.currentSettings)) {
      return false;
    }
    this.currentSettings = next;
    this.guests = this.dropGone();
    return this.touched();
  }

  addTable(id: string, layout: TableLayout): void {
    const table = { id, ...this.floor.checked(layout) };
    assertTableSet([...this.tablesById.values(), table]);
    this.tablesById.set(id, table);
    this.touched();
  }

  /**
   * `false` : elle était déjà ainsi.
   *
   * @throws {TableOccupiedError} des convives sont assis sur les places retirées ou désactivées.
   */
  changeTable(id: string, layout: TableLayout): boolean {
    const current = this.table(id);
    const next = { id, ...this.floor.checked(layout) };
    if (sameLayout(current, next)) {
      return false;
    }
    assertTableSet([...this.tables.filter((table) => table.id !== id), next]);
    this.seats.assertEmptyBeyond(current, next.seats, this.label);
    this.seats.assertEmptyAt(current, next.closedSeats, this.label);
    this.tablesById.set(id, next);
    return this.touched();
  }

  /**
   * Rend la table retirée.
   *
   * @throws {TableOccupiedError} quelqu'un y est assis.
   */
  removeTable(id: string): PlanTable {
    const table = this.table(id);
    this.seats.assertEmptyBeyond(table, 0, this.label);
    this.tablesById.delete(id);
    this.touched();
    return table;
  }

  /**
   * Pose un espace et ses tables, données dans son repère. Une table dont le numéro est pris
   * reçoit le premier libre après lui.
   */
  addSpace(space: SpaceToPlace, tables: readonly PlanTable[]): SpaceTables {
    const floor = this.floor.with(space);
    const added = entering(floor, space, this.tables, tables);
    assertTableSet([...this.tablesById.values(), ...added]);
    this.currentFloor = floor;
    added.forEach((table) => this.tablesById.set(table.id, table));
    this.touched();
    return { roomId: space.roomId, tables: added };
  }

  /**
   * Remplace les tables d'un espace par celles d'une de ses mises en place, numérotées
   * comme à la pose. `null` : elles y étaient déjà.
   *
   * @throws {BareSpaceError} dessiné vide, il n'est la copie d'aucun espace du lieu.
   * @throws {SeatingSetupNotFoundError} elle est d'un autre espace.
   * @throws {SetupOutsideSpaceError}
   * @throws {TableOccupiedError} quelqu'un est assis à une table qui partirait.
   */
  layOut(number: number, { setup, tables }: SetupCopy): SpaceTables | null {
    const space = this.floor.space(number);
    if (space.roomId === null) {
      throw new BareSpaceError();
    }
    if (setup !== null) {
      assertFits(setup, tables, space);
    }
    const setupId = setup?.id ?? null;
    const leaving = this.tablesIn(number);
    const gone = new Set(leaving.map(({ id }) => id));
    const staying = this.tables.filter(({ id }) => !gone.has(id));
    const laid = entering(this.floor, space, staying, tables);
    if (space.setupId === setupId && sameTables(leaving, byNumber(laid))) {
      return null;
    }
    leaving.forEach((table) => {
      this.seats.assertEmptyBeyond(table, 0, this.label);
    });
    assertTableSet([...staying, ...laid]);
    this.currentFloor = this.floor.laidOut(number, setupId);
    leaving.forEach(({ id }) => this.tablesById.delete(id));
    laid.forEach((table) => this.tablesById.set(table.id, table));
    this.touched();
    return { roomId: space.roomId, tables: laid };
  }

  /** Ses tables et leurs convives le suivent ; `false` : il y était déjà. */
  moveSpace(number: number, to: PlanPoint): boolean {
    const from = this.floor.space(number);
    if (from.xCm === to.xCm && from.yCm === to.yCm) {
      return false;
    }
    const carried = this.tablesIn(number);
    this.currentFloor = this.floor.moved(number, to);
    const by = { xCm: to.xCm - from.xCm, yCm: to.yCm - from.yCm };
    carried.forEach((table) => this.tablesById.set(table.id, shifted(table, by)));
    return this.touched();
  }

  /**
   * Il emporte ses tables.
   *
   * @throws {TableOccupiedError} quelqu'un est assis à l'une d'elles.
   */
  removeSpace(number: number): SpaceTables {
    const { roomId } = this.floor.space(number);
    const tables = this.tablesIn(number);
    const floor = this.floor.without(number);
    tables.forEach((table) => {
      this.seats.assertEmptyBeyond(table, 0, this.label);
    });
    this.currentFloor = floor;
    tables.forEach(({ id }) => this.tablesById.delete(id));
    this.touched();
    return { roomId, tables };
  }

  private tablesIn(number: number): readonly PlanTable[] {
    return this.tables.filter((table) => this.floor.spaceAt(table)?.number === number);
  }

  /**
   * Assoit ces réservations, chacune avec sa tablée verrouillée, sur ces
   * tables remplies dans l'ordre reçu. Tous leurs convives, ou aucun. Les
   * places qu'ils avaient comptent comme libres.
   *
   * @param sectionNumber la partie visée d'une seule table découpée ; `null` : au mieux.
   * @throws {NotEnoughSeatsError}
   * @throws {UnknownSectionError}
   */
  placeBookings(
    bookingRefs: readonly string[],
    tableIds: readonly string[],
    sectionNumber: number | null = null,
  ): Placement | null {
    const refs = this.parties.withLocked(bookingRefs);
    const moving = this.guests.guestsOf(refs).map(({ ref }) => ref);
    const tables = [...new Set(tableIds)].map((id) => this.table(id));
    const wide = tables.map((table) => this.seats.fillable(table, new Set(moving)));
    const fillable = sectionNumber === null ? wide : [withinSection(tables, wide, sectionNumber)];
    const missing = missingSeats(moving.length, fillable);
    if (missing > 0) {
      throw new NotEnoughSeatsError(
        missing,
        tables.map(({ number }) => number),
        sectionNumber === null ? null : sectionName(sectionNumber),
      );
    }
    const placed = fillTables(moving, fillable);
    if (moving.every((ref) => samePosition(this.seatOf(ref), placed.get(ref) ?? null))) {
      return null;
    }
    placed.forEach((position, ref) => {
      this.seats.seat(ref, position);
    });
    this.touched();
    const used = new Set([...placed.values()].map(({ tableId }) => tableId));
    return {
      bookingCount: refs.length,
      guestCount: moving.length,
      tableNumbers: tables.filter(({ id }) => used.has(id)).map(({ number }) => number),
    };
  }

  /**
   * Déplace un seul convive. Sans numéro de place : la première libre, et
   * celui qui est déjà à cette table y reste.
   *
   * @returns où il est maintenant ; `null` : il y était déjà.
   * @throws {LockedPartyError} sa tablée est verrouillée.
   * @throws {SeatTakenError}
   */
  moveGuest(
    guestRef: string,
    tableId: string,
    seatNumber: number | null,
  ): { readonly tableNumber: number; readonly seatNumber: number } | null {
    const guest = this.guests.guest(guestRef);
    const table = this.table(tableId);
    const current = this.seatOf(guestRef);
    if (current?.tableId === tableId && (seatNumber ?? current.seatNumber) === current.seatNumber) {
      return null;
    }
    if (this.partyOf(guest.bookingRef)?.locked === true) {
      throw new LockedPartyError(guest.label);
    }
    const target = seatNumber ?? this.seats.firstFree(table);
    this.seats.assertFree(table, target, this.label);
    this.seats.seat(guestRef, { tableId, seatNumber: target });
    this.touched();
    return { tableNumber: table.number, seatNumber: target };
  }

  /** Rend les places de ces réservations, tablées verrouillées entières ; `null` : aucune n'en avait. */
  releaseBookings(
    bookingRefs: readonly string[],
  ): { readonly bookingCount: number; readonly guestCount: number } | null {
    const refs = this.parties.withLocked(bookingRefs);
    const seated = this.guests.guestsOf(refs).filter(({ ref }) => this.seats.release(ref));
    if (seated.length === 0) {
      return null;
    }
    this.touched();
    return { bookingCount: refs.length, guestCount: seated.length };
  }

  /** Réunit des réservations ; les tablées qu'elles avaient fusionnent, personne ne bouge. */
  formParty(
    bookingRefs: readonly string[],
    freshId: string,
  ): { readonly party: Party; readonly changed: boolean } {
    this.guests.guestsOf(bookingRefs);
    const formed = this.parties.form(bookingRefs, freshId);
    if (formed.changed) {
      this.touched();
    }
    return formed;
  }

  setLocked(partyId: string, locked: boolean): boolean {
    return this.parties.setLocked(partyId, locked) && this.touched();
  }

  /** Personne ne change de place ; réduite à une réservation, la tablée disparaît. */
  detachBooking(partyId: string, bookingRef: string): boolean {
    return this.parties.detach(partyId, bookingRef) && this.touched();
  }

  toPersistence(): PlanSnapshot {
    return {
      subject: this.subject,
      spaces: this.floor.spaces,
      ...this.currentSettings,
      tables: this.tables,
      assignments: this.seats.all,
      parties: this.parties.all,
      version: this.currentVersion,
    };
  }

  /** Retire les convives et les réservations morts, ou dont la catégorie ne s'assoit plus. */
  private dropGone(): GuestRoster {
    const roster = GuestRoster.of(this.live, this.currentSettings.seatedCategoryIds);
    this.seats.retain((ref) => roster.hasGuest(ref));
    this.parties.retain((ref) => roster.hasBooking(ref));
    return roster;
  }

  private touched(): true {
    this.currentVersion += 1;
    return true;
  }

  /** @throws {SeatingTableNotFoundError} */
  private table(id: string): PlanTable {
    const table = this.tablesById.get(id);
    if (table === undefined) {
      throw new SeatingTableNotFoundError();
    }
    return table;
  }
}

/** @throws {UnknownSectionError} plusieurs tables, ou une partie que la table n'a pas. */
function withinSection(
  [table, ...others]: readonly PlanTable[],
  [fillable]: readonly FillableTable[],
  sectionNumber: number,
): FillableTable {
  if (
    table === undefined ||
    fillable === undefined ||
    others.length > 0 ||
    table.sections[sectionNumber - 1] === undefined
  ) {
    throw new UnknownSectionError();
  }
  return { ...fillable, taken: onlySection(table.sections, sectionNumber, fillable.taken) };
}

function samePosition(a: SeatPosition | null, b: SeatPosition | null): boolean {
  return a?.tableId === b?.tableId && a?.seatNumber === b?.seatNumber;
}

function byNumber(tables: readonly PlanTable[]): readonly PlanTable[] {
  return [...tables].sort((a, b) => a.number - b.number);
}

/**
 * Des tables données dans le repère d'un espace, prêtes pour le plan. Un centre posé sur le
 * mur rentre d'un centimètre : sur un mur commun, la table serait à l'espace voisin, et ne
 * partirait pas avec le sien.
 */
function entering(
  floor: PlanFloor,
  space: PlanPoint & Floor,
  staying: readonly PlanTable[],
  tables: readonly PlanTable[],
): readonly PlanTable[] {
  return numberedBeside(staying, tables).map((table) => ({
    id: table.id,
    ...floor.checked(shifted(offTheWall(table, space), space)),
  }));
}

function offTheWall(table: PlanTable, { widthCm, lengthCm }: Floor): PlanTable {
  const inside = (cm: number, size: number) => Math.min(Math.max(cm, 1), size - 1);
  return { ...table, xCm: inside(table.xCm, widthCm), yCm: inside(table.yCm, lengthCm) };
}

function assertFits(
  { roomId, name }: NonNullable<SetupCopy["setup"]>,
  tables: readonly PlanTable[],
  space: PlanSpace,
): void {
  if (roomId !== space.roomId) {
    throw new SeatingSetupNotFoundError();
  }
  if (!areOnFloor(tables, space)) {
    throw new SetupOutsideSpaceError(name);
  }
}
