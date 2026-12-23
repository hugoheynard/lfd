import type { SeatingTableLayout, SeatingTableShape } from "@lfd/backoffice-contracts";

import {
  CHAIR_REACH_CM,
  type FloorPoint,
  type FloorSize,
  insideRoom,
  overlaps,
  sticksOut,
} from "./geometry";

/** Ce que l'éditeur rend : une salle entière, telle que dessinée. */
export interface RoomDrawing extends FloorSize {
  readonly name: string;
  readonly tables: readonly SeatingTableLayout[];
}

export const MAX_TABLE_NUMBER = 999;
export const MAX_SEATS = 60;

/** Le pas de recherche d'un endroit libre. */
const SCAN_STEP_CM = 25;

const NEW_TABLES: Readonly<
  Record<
    SeatingTableShape,
    Pick<SeatingTableLayout, "shape" | "widthCm" | "lengthCm" | "rotationDeg" | "seats">
  >
> = {
  round: { shape: "round", widthCm: 150, lengthCm: 150, rotationDeg: 0, seats: 8 },
  rectangle: { shape: "rectangle", widthCm: 180, lengthCm: 80, rotationDeg: 0, seats: 6 },
};

/** À l'écran, les longueurs se lisent en mètres. */
export function metresOf(cm: number): number {
  return cm / 100;
}

/** `null` : pas une longueur. */
export function centimetresOf(metres: number | null): number | null {
  return metres === null || !Number.isFinite(metres) || metres <= 0
    ? null
    : Math.round(metres * 100);
}

/** Le premier numéro libre ; `null` : les 999 sont pris. */
export function firstFreeNumber(tables: readonly SeatingTableLayout[]): number | null {
  const taken = new Set(tables.map(({ number }) => number));
  for (let number = 1; number <= MAX_TABLE_NUMBER; number += 1) {
    if (!taken.has(number)) {
      return number;
    }
  }
  return null;
}

/** Une table neuve, à un endroit libre. `null` : plus de numéro. */
export function newTable(
  shape: SeatingTableShape,
  room: FloorSize,
  tables: readonly SeatingTableLayout[],
): SeatingTableLayout | null {
  return addedLike(NEW_TABLES[shape], room, tables);
}

/** La même table, sous le premier numéro libre et à un endroit libre. */
export function duplicateOf(
  table: SeatingTableLayout,
  room: FloorSize,
  tables: readonly SeatingTableLayout[],
): SeatingTableLayout | null {
  const { shape, widthCm, lengthCm, rotationDeg, seats } = table;
  return addedLike({ shape, widthCm, lengthCm, rotationDeg, seats }, room, tables);
}

function addedLike(
  model: Omit<SeatingTableLayout, "number" | "xCm" | "yCm">,
  room: FloorSize,
  tables: readonly SeatingTableLayout[],
): SeatingTableLayout | null {
  const number = firstFreeNumber(tables);
  if (number === null) {
    return null;
  }
  const table = { ...model, number, xCm: 0, yCm: 0 };
  return { ...table, ...freeSpot(table, room, tables) };
}

/** Le premier endroit où la table tient avec ses chaises ; sinon le milieu de la salle. */
function freeSpot(
  table: SeatingTableLayout,
  room: FloorSize,
  tables: readonly SeatingTableLayout[],
): FloorPoint {
  for (let yCm = CHAIR_REACH_CM; yCm <= room.lengthCm; yCm += SCAN_STEP_CM) {
    for (let xCm = CHAIR_REACH_CM; xCm <= room.widthCm; xCm += SCAN_STEP_CM) {
      const candidate = { ...table, xCm: Math.round(xCm), yCm: Math.round(yCm) };
      const fits =
        !sticksOut(withChairs(candidate), room) &&
        tables.every((held) => !overlaps(candidate, held, CHAIR_REACH_CM));
      if (fits) {
        return { xCm: candidate.xCm, yCm: candidate.yCm };
      }
    }
  }
  return insideRoom(table, { xCm: room.widthCm / 2, yCm: room.lengthCm / 2 }, room);
}

function withChairs(table: SeatingTableLayout): SeatingTableLayout {
  return {
    ...table,
    widthCm: table.widthCm + 2 * CHAIR_REACH_CM,
    lengthCm: table.lengthCm + 2 * CHAIR_REACH_CM,
  };
}

/** Les tables à signaler, et la phrase qui le dit. `null` : rien à dire. */
export interface LayoutWarning {
  readonly numbers: ReadonlySet<number>;
  readonly message: string;
}

export function overlapWarning(tables: readonly SeatingTableLayout[]): LayoutWarning | null {
  const pairs = tables.flatMap((table, index) =>
    tables
      .slice(index + 1)
      .filter((other) => overlaps(table, other))
      .map((other) => [table.number, other.number] as const),
  );
  if (pairs.length === 0) {
    return null;
  }
  const names = pairs.map(([a, b]) => `${a} et ${b}`).join(", ");
  return {
    numbers: new Set(pairs.flat()),
    message: `Ces tables se chevauchent : ${names}.`,
  };
}

export function outsideWarning(
  tables: readonly SeatingTableLayout[],
  room: FloorSize,
): LayoutWarning | null {
  const numbers = tables.filter((table) => sticksOut(table, room)).map(({ number }) => number);
  if (numbers.length === 0) {
    return null;
  }
  return {
    numbers: new Set(numbers),
    message:
      numbers.length === 1
        ? `La table ${numbers[0]} dépasse de la salle.`
        : `Ces tables dépassent de la salle : ${numbers.join(", ")}.`,
  };
}

/** Deux tables ne portent pas le même numéro. */
export function hasDuplicateNumber(tables: readonly SeatingTableLayout[]): boolean {
  return new Set(tables.map(({ number }) => number)).size !== tables.length;
}
