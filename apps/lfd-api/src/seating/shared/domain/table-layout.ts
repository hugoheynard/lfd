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

/** Une table dans la salle ; `xCm`, `yCm` : son centre. */
export interface TableLayout {
  readonly number: number;
  readonly shape: TableShape;
  readonly xCm: number;
  readonly yCm: number;
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly rotationDeg: number;
  readonly seats: number;
}

const FLOOR = { min: 100, max: 20_000 } as const;
const SIZE = { min: 40, max: 2_000 } as const;
const SEATS = { min: 1, max: 60 } as const;
const NUMBER = { min: 1, max: 999 } as const;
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

/**
 * Une table qui tient dans cette salle. Seul son CENTRE doit y être : une table
 * collée au mur, ou tournée, déborde un peu sur le dessin sans être fausse.
 *
 * @throws {InvalidTableError}
 */
export function checkedTable(table: TableLayout, floor: Floor): TableLayout {
  if (!within(table.number, NUMBER)) {
    throw new InvalidTableError(
      `Le numéro d'une table va de ${String(NUMBER.min)} à ${String(NUMBER.max)}.`,
    );
  }
  const refuse = (rule: string): never => {
    throw new InvalidTableError(`Table ${String(table.number)} : ${rule}`);
  };
  if (!within(table.seats, SEATS)) {
    refuse(`le nombre de places va de ${String(SEATS.min)} à ${String(SEATS.max)}.`);
  }
  if (!within(table.widthCm, SIZE) || !within(table.lengthCm, SIZE)) {
    refuse(`ses côtés vont de ${String(SIZE.min)} à ${String(SIZE.max)} centimètres.`);
  }
  if (table.shape === "round" && table.widthCm !== table.lengthCm) {
    refuse("une table ronde a la même largeur et la même longueur, son diamètre.");
  }
  if (!within(table.rotationDeg, ROTATION)) {
    refuse(`sa rotation va de ${String(ROTATION.min)} à ${String(ROTATION.max)} degrés.`);
  }
  if (
    !within(table.xCm, { min: 0, max: floor.widthCm }) ||
    !within(table.yCm, { min: 0, max: floor.lengthCm })
  ) {
    refuse("son centre doit être dans la salle.");
  }
  return layoutOf(table);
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

/** Les seuls champs du dessin, dans un ordre fixe. */
export function layoutOf(table: TableLayout): TableLayout {
  const { number, shape, xCm, yCm, widthCm, lengthCm, rotationDeg, seats } = table;
  return { number, shape, xCm, yCm, widthCm, lengthCm, rotationDeg, seats };
}

export function sameLayout(a: TableLayout, b: TableLayout): boolean {
  return JSON.stringify(layoutOf(a)) === JSON.stringify(layoutOf(b));
}

export function seatCount(tables: readonly Pick<TableLayout, "seats">[]): number {
  return tables.reduce((total, { seats }) => total + seats, 0);
}
