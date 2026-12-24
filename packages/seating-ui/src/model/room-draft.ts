import type {
  SeatingBlock,
  SeatingDoor,
  SeatingPartition,
  SeatingTableFurniture,
  SeatingTableLayout,
  SeatingTableModelView,
  SeatingTableShape,
} from "@lfd/backoffice-contracts";

import {
  CHAIR_REACH_CM,
  type FloorPoint,
  type FloorSize,
  insideRoom,
  overlaps,
  sticksOut,
} from "./geometry";

/** Ce que l'éditeur d'un espace rend : sa structure, sans aucune table. */
export interface RoomDrawing extends FloorSize {
  readonly name: string;
  /** Combien de personnes y tiennent ; `null` : pas encore dit. */
  readonly maxAttendance: number | null;
  readonly doors: readonly SeatingDoor[];
  readonly partitions: readonly SeatingPartition[];
  readonly blocks: readonly SeatingBlock[];
}

/** Ce que l'éditeur d'une mise en place rend : son nom et ses tables. */
export interface SetupDrawing {
  readonly name: string;
  readonly tables: readonly SeatingTableLayout[];
}

/** Aucun plafond métier : le plus grand entier que la base range. */
export const MAX_TABLE_NUMBER = 2_147_483_647;
export const MAX_SEATS = 60;

/** Le pas de recherche d'un endroit libre. */
const SCAN_STEP_CM = 25;
/** Une salle immense se parcourt à plus grands pas. */
const MAX_SCAN_STEPS = 80;

const NEW_TABLES: Readonly<Record<SeatingTableShape, SeatingTableFurniture>> = {
  round: { shape: "round", widthCm: 150, lengthCm: 150, seats: 8, arrangement: "around" },
  rectangle: { shape: "rectangle", widthCm: 180, lengthCm: 80, seats: 6, arrangement: "around" },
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

/**
 * Le premier numéro libre après celui-ci : une salle numérotée comme la caisse, à
 * partir de 410, continue à 411. `null` : il n'y en a plus.
 */
export function freeNumberAfter(
  after: number,
  tables: readonly SeatingTableLayout[],
): number | null {
  const taken = new Set(tables.map(({ number }) => number));
  let number = after + 1;
  while (taken.has(number)) {
    number += 1;
  }
  return number > MAX_TABLE_NUMBER ? null : number;
}

/** Une table neuve, à un endroit libre, à la suite des numéros. `null` : plus de numéro. */
export function newTable(
  furniture: SeatingTableShape | SeatingTableFurniture,
  room: FloorSize,
  tables: readonly SeatingTableLayout[],
  modelId: string | null = null,
): SeatingTableLayout | null {
  const { shape, widthCm, lengthCm, seats, arrangement } =
    typeof furniture === "string" ? NEW_TABLES[furniture] : furniture;
  const number = freeNumberAfter(Math.max(0, ...tables.map((held) => held.number)), tables);
  const placedAt = { xCm: 0, yCm: 0, rotationDeg: 0, sections: [], closedSeats: [], modelId };
  return number === null
    ? null
    : atFreeSpot(
        { number, shape, widthCm, lengthCm, seats, arrangement, ...placedAt },
        room,
        tables,
      );
}

/** La même table sous le numéro suivant, au plus près de l'originale. */
export function duplicateOf(
  table: SeatingTableLayout,
  room: FloorSize,
  tables: readonly SeatingTableLayout[],
): SeatingTableLayout | null {
  const number = freeNumberAfter(table.number, tables);
  return number === null ? null : atFreeSpot({ ...table, number }, room, tables);
}

/** L'endroit libre le plus proche d'où elle est, chaises comprises ; sinon le milieu. */
function atFreeSpot(
  table: SeatingTableLayout,
  room: FloorSize,
  tables: readonly SeatingTableLayout[],
): SeatingTableLayout {
  const distance = ({ xCm, yCm }: FloorPoint): number =>
    Math.hypot(xCm - table.xCm, yCm - table.yCm);
  const spot = scannedSpots(room)
    .sort((a, b) => distance(a) - distance(b))
    .find((point) => {
      const candidate = { ...table, ...point };
      return (
        !sticksOut(withChairs(candidate), room) &&
        tables.every((held) => !overlaps(candidate, held, CHAIR_REACH_CM))
      );
    });
  const middle = { xCm: room.widthCm / 2, yCm: room.lengthCm / 2 };
  return { ...table, ...(spot ?? insideRoom(table, middle, room)) };
}

function scannedSpots(room: FloorSize): FloorPoint[] {
  const along = (sizeCm: number): readonly number[] => {
    const step = Math.max(SCAN_STEP_CM, sizeCm / MAX_SCAN_STEPS);
    return Array.from({ length: Math.floor((sizeCm - CHAIR_REACH_CM) / step) + 1 }, (_, index) =>
      Math.round(CHAIR_REACH_CM + index * step),
    );
  };
  return along(room.lengthCm).flatMap((yCm) => along(room.widthCm).map((xCm) => ({ xCm, yCm })));
}

/** Une table et l'espace que prennent ses chaises. */
export function withChairs(table: SeatingTableLayout): SeatingTableLayout {
  return {
    ...table,
    widthCm: table.widthCm + 2 * CHAIR_REACH_CM,
    lengthCm: table.lengthCm + 2 * CHAIR_REACH_CM,
  };
}

/** Combien de copies de ce modèle sont posées. */
export function placedOf(modelId: string, tables: readonly SeatingTableLayout[]): number {
  return tables.filter((table) => table.modelId === modelId).length;
}

/** Plus de tables posées que le lieu n'en possède : on prévient, on peut en louer. */
export function stockWarning(
  models: readonly SeatingTableModelView[],
  tables: readonly SeatingTableLayout[],
): LayoutWarning | null {
  const over = models.flatMap(({ id, name, stock }) => {
    const placed = placedOf(id, tables);
    return stock !== null && placed > stock ? [`${name}, ${placed} pour ${stock}`] : [];
  });
  if (over.length === 0) {
    return null;
  }
  return {
    // Aucune table n'est fautive plus qu'une autre : rien ne se signale sur le plan.
    numbers: new Set(),
    message: `Plus de tables posées que disponibles : ${over.join(" ; ")}.`,
  };
}

/** Les tables à signaler, et la phrase qui le dit. `null` : rien à dire. */
export interface LayoutWarning {
  readonly numbers: ReadonlySet<number>;
  readonly message: string;
  /** À régler d'abord : une sortie de secours bouchée. */
  readonly severe?: boolean;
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
        ? `La table ${numbers[0]} dépasse de l’espace.`
        : `Ces tables dépassent de l’espace : ${numbers.join(", ")}.`,
  };
}

/** Les champs du contrat, sans la clé d'écran, dans un ordre fixe. */
export function layoutOf(table: SeatingTableLayout): SeatingTableLayout {
  const { number, shape, xCm, yCm, widthCm, lengthCm, rotationDeg, seats } = table;
  const { arrangement, sections, closedSeats, modelId } = table;
  return {
    number,
    shape,
    xCm,
    yCm,
    widthCm,
    lengthCm,
    rotationDeg,
    seats,
    arrangement,
    sections,
    closedSeats,
    modelId,
  };
}

/** Les places où l'on peut s'asseoir. */
export function openSeatCount(tables: readonly SeatingTableLayout[]): number {
  return tables.reduce((sum, { seats, closedSeats }) => sum + seats - closedSeats.length, 0);
}

/** Deux tables ne portent pas le même numéro. */
export function hasDuplicateNumber(tables: readonly SeatingTableLayout[]): boolean {
  return new Set(tables.map(({ number }) => number)).size !== tables.length;
}
