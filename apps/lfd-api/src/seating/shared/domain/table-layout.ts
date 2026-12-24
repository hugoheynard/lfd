import {
  InvalidFloorError,
  InvalidTableError,
  TableNumberTakenError,
  TooManyTablesError,
} from "./layout-errors.js";

/** Le sol d'une salle, en centimètres. */
export interface Floor {
  readonly widthCm: number;
  readonly lengthCm: number;
}

export type TableShape = "round" | "rectangle";

/** `around` : tout autour. `facing` : sur les deux grands côtés, les bouts vides. */
export type TableArrangement = "around" | "facing";

/** Une table sans sa place dans la salle : le meuble, ses chaises et leur répartition. */
export interface TableFurniture {
  readonly shape: TableShape;
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly seats: number;
  readonly arrangement: TableArrangement;
}

/** Les numéros de place, partie par partie. */
export type TableSections = readonly (readonly number[])[];

/** Une table dans la salle ; `xCm`, `yCm` : son centre. */
export interface TableLayout extends TableFurniture {
  readonly number: number;
  /** Les places de chaque partie d'une table découpée ; vide : d'un seul tenant. */
  readonly sections: TableSections;
  /** Les places désactivées : personne ne s'y assoit. */
  readonly closedSeats: readonly number[];
  /** Le modèle dont elle est la copie : une trace, pour compter le stock. */
  readonly modelId: string | null;
  readonly xCm: number;
  readonly yCm: number;
  readonly rotationDeg: number;
}

const FLOOR = { min: 100, max: 20_000 } as const;
const SIZE = { min: 40, max: 2_000 } as const;
const SEATS = { min: 1, max: 60 } as const;
/** Pas de plafond métier : celui de la colonne, un entier Postgres. */
const NUMBER = { min: 1, max: 2_147_483_647 } as const;
const SECTIONS = { min: 2, max: 6 } as const;
const ROTATION = { min: 0, max: 359 } as const;
const MAX_TABLES = 200;

function within(value: number, { min, max }: { readonly min: number; readonly max: number }) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

/** @throws {InvalidFloorError} */
export function checkedFloor({ widthCm, lengthCm }: Floor): Floor {
  if (!within(widthCm, FLOOR) || !within(lengthCm, FLOOR)) {
    throw new InvalidFloorError(FLOOR.min, FLOOR.max);
  }
  return { widthCm, lengthCm };
}

/** Ce qui ne va pas dans le meuble, à dire après son nom ou son numéro ; `null` : rien. */
export function furnitureFlaw(table: TableFurniture): string | null {
  if (!within(table.seats, SEATS)) {
    return `le nombre de places va de ${String(SEATS.min)} à ${String(SEATS.max)}.`;
  }
  if (!within(table.widthCm, SIZE) || !within(table.lengthCm, SIZE)) {
    return `ses côtés vont de ${String(SIZE.min)} à ${String(SIZE.max)} centimètres.`;
  }
  if (table.shape === "round" && table.widthCm !== table.lengthCm) {
    return "une table ronde a la même largeur et la même longueur, son diamètre.";
  }
  if (table.shape === "round" && table.arrangement === "facing") {
    return "on s'assoit tout autour d'une table ronde, pas en face à face.";
  }
  return null;
}

/**
 * Une table qui tient dans cette salle. Seul son CENTRE doit y être : une table
 * collée au mur, ou tournée, déborde un peu sur le dessin sans être fausse.
 *
 * @throws {InvalidTableError}
 */
export function checkedTable(table: TableLayout, floor: Floor): TableLayout {
  if (!within(table.number, NUMBER)) {
    throw new InvalidTableError(
      "Le numéro d'une table est un nombre entier, à partir de 1, sans virgule.",
    );
  }
  const refuse = (rule: string): never => {
    throw new InvalidTableError(`Table ${String(table.number)} : ${rule}`);
  };
  const flaw = furnitureFlaw(table);
  if (flaw !== null) {
    refuse(flaw);
  }
  if (!sharesItsSeats(table)) {
    refuse(
      `découpée, elle a de ${String(SECTIONS.min)} à ${String(SECTIONS.max)} parties, qui se partagent toutes ses places. Refaites la découpe.`,
    );
  }
  if (!closesItsOwnSeats(table)) {
    refuse("ses places désactivées sont des siennes, et il en reste au moins une ouverte.");
  }
  if (!within(table.rotationDeg, ROTATION)) {
    refuse(`sa rotation va de ${String(ROTATION.min)} à ${String(ROTATION.max)} degrés.`);
  }
  if (!areOnFloor([table], floor)) {
    refuse("son centre doit être dans l'espace.");
  }
  return layoutOf(table);
}

/** Toutes ont leur centre dans ce sol, bords compris. */
export function areOnFloor(
  tables: readonly Pick<TableLayout, "xCm" | "yCm">[],
  floor: Floor,
): boolean {
  return tables.every(
    ({ xCm, yCm }) =>
      within(xCm, { min: 0, max: floor.widthCm }) && within(yCm, { min: 0, max: floor.lengthCm }),
  );
}

/**
 * Ce qu'une salle peut porter de tables, numéros uniques compris.
 *
 * @throws {TooManyTablesError}
 * @throws {TableNumberTakenError}
 */
export function assertTableSet(tables: readonly Pick<TableLayout, "number">[]): void {
  if (tables.length > MAX_TABLES) {
    throw new TooManyTablesError(MAX_TABLES);
  }
  const numbers = new Set<number>();
  for (const { number } of tables) {
    if (numbers.has(number)) {
      throw new TableNumberTakenError(number);
    }
    numbers.add(number);
  }
}

export function furnitureOf(table: TableFurniture): TableFurniture {
  const { shape, widthCm, lengthCm, seats, arrangement } = table;
  return { shape, widthCm, lengthCm, seats, arrangement };
}

/** D'un seul tenant, ou chaque place dans une partie et une seule. */
function sharesItsSeats({ seats, sections }: TableLayout): boolean {
  if (sections.length === 0) {
    return true;
  }
  const shared = sections.flat();
  return (
    within(sections.length, SECTIONS) &&
    sections.every((part) => part.length > 0) &&
    shared.length === seats &&
    new Set(shared).size === seats &&
    shared.every((seat) => within(seat, { min: 1, max: seats }))
  );
}

function closesItsOwnSeats({ seats, closedSeats }: TableLayout): boolean {
  return (
    closedSeats.length < seats &&
    new Set(closedSeats).size === closedSeats.length &&
    closedSeats.every((seat) => within(seat, { min: 1, max: seats }))
  );
}

/** Les seuls champs du dessin, dans un ordre fixe. */
export function layoutOf(table: TableLayout): TableLayout {
  const { number, xCm, yCm, rotationDeg, modelId } = table;
  const sections = table.sections.map((seats) => [...seats]);
  const closedSeats = [...table.closedSeats].sort((a, b) => a - b);
  return { number, xCm, yCm, rotationDeg, ...furnitureOf(table), sections, closedSeats, modelId };
}

export function sameLayout(a: TableLayout, b: TableLayout): boolean {
  return JSON.stringify(layoutOf(a)) === JSON.stringify(layoutOf(b));
}

/** Les mêmes tables, dans le même ordre. */
export function sameTables(a: readonly TableLayout[], b: readonly TableLayout[]): boolean {
  return (
    a.length === b.length &&
    a.every((table, index) => {
      const other = b[index];
      return other !== undefined && sameLayout(table, other);
    })
  );
}

/** Les places où l'on peut s'asseoir. */
export function seatCount(tables: readonly Pick<TableLayout, "seats" | "closedSeats">[]): number {
  return tables.reduce((total, { seats, closedSeats }) => total + seats - closedSeats.length, 0);
}
