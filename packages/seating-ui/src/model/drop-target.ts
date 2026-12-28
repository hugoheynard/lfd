import {
  CHAIR_CM,
  CHAIR_REACH_CM,
  openChairsOf,
  covers,
  type FloorPoint,
  type FloorTable,
} from "./geometry";
import { sectionAt, sectionOf } from "./table-sections";

/** Ce qu'un dépôt vise : une chaise, ou la table (`seatNumber` nul). */
export interface DropTarget {
  readonly tableKey: string;
  readonly seatNumber: number | null;
  /** La partie visée d'une table découpée ; `null` : d'un seul tenant. */
  readonly sectionNumber: number | null;
}

/** Un doigt vise large : une chaise se prend un peu au-delà de son dessin. */
const CHAIR_GRAB_CM = CHAIR_CM * 0.65;

/** Ce qu'un dépôt à cet endroit vise ; une chaise l'emporte sur sa table. */
export function dropTargetAt(tables: readonly FloorTable[], point: FloorPoint): DropTarget | null {
  const chairs = tables.flatMap((table) =>
    openChairsOf(table).map((chair) => ({
      table,
      seatNumber: chair.number,
      distance: Math.hypot(chair.xCm - point.xCm, chair.yCm - point.yCm),
    })),
  );
  const [nearest] = chairs
    .filter(({ distance }) => distance <= CHAIR_GRAB_CM)
    .sort((a, b) => a.distance - b.distance);
  if (nearest !== undefined) {
    const { table, seatNumber } = nearest;
    return {
      tableKey: table.key,
      seatNumber,
      sectionNumber: sectionOf(table.sections, seatNumber),
    };
  }
  const table =
    tables.find((held) => covers(held, point)) ??
    tables.find((held) => covers(held, point, CHAIR_REACH_CM));
  return table === undefined
    ? null
    : { tableKey: table.key, seatNumber: null, sectionNumber: sectionAt(table, point) };
}
