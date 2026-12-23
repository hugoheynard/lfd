import type { SeatingBlock, SeatingBlockKind, SeatingTableLayout } from "@lfd/backoffice-contracts";

import { alignedAt, type Guide } from "./alignment";
import {
  type FloorPoint,
  type FloorSize,
  type Footprint,
  localTo,
  overlaps,
  placed,
} from "./geometry";
import { type LayoutWarning, withChairs } from "./room-draft";

export const BLOCK_LABELS: Readonly<Record<SeatingBlockKind, string>> = {
  bar: "Bar",
  furniture: "Meuble",
  zone: "Zone à garder libre",
};
export const BLOCK_OPTIONS = (["bar", "furniture", "zone"] as const).map((value) => ({
  value,
  label: BLOCK_LABELS[value],
}));

const NEW_BLOCKS: Readonly<Record<SeatingBlockKind, FloorSize>> = {
  bar: { widthCm: 300, lengthCm: 70 },
  furniture: { widthCm: 120, lengthCm: 60 },
  zone: { widthCm: 300, lengthCm: 200 },
};
const MIN_SIDE_CM = 10;
const MAX_SIDE_CM = 20_000;
/** Sans alignement proche, un côté se pose sur ce pas. */
const SNAP_CM = 5;
/** La rotation se cale tous les quinze degrés, à cinq près. */
const TURN_STEP_DEG = 15;
const TURN_REACH_DEG = 5;

/** Un coin, vu du centre : à gauche ou à droite, en haut ou en bas. */
export interface Corner {
  readonly x: -1 | 1;
  readonly y: -1 | 1;
}
export const CORNERS: readonly Corner[] = [
  { x: -1, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
];

export function blockName({ name, kind, number }: SeatingBlock): string {
  return name.trim() === "" ? `${kind === "zone" ? "Zone" : BLOCK_LABELS[kind]} ${number}` : name;
}

export function blockFootprint(block: SeatingBlock): Footprint {
  const { xCm, yCm, widthCm, lengthCm, rotationDeg } = block;
  return { shape: "rectangle", xCm, yCm, widthCm, lengthCm, rotationDeg };
}

/** Droits et pleins, ils servent de repère et de butée ; une zone laisse passer. */
export function solidFootprints(blocks: readonly SeatingBlock[]): readonly Footprint[] {
  return blocks
    .filter(({ kind, rotationDeg }) => kind !== "zone" && rotationDeg % 90 === 0)
    .map(blockFootprint);
}

export function newBlock(
  kind: SeatingBlockKind,
  at: FloorPoint,
  room: FloorSize,
  blocks: readonly SeatingBlock[],
): SeatingBlock {
  const size = NEW_BLOCKS[kind];
  const drawn: SeatingBlock = {
    number: Math.max(0, ...blocks.map(({ number }) => number)) + 1,
    kind,
    name: "",
    xCm: 0,
    yCm: 0,
    widthCm: Math.min(size.widthCm, room.widthCm),
    lengthCm: Math.min(size.lengthCm, room.lengthCm),
    rotationDeg: 0,
  };
  return { ...drawn, ...movedBlock(drawn, at, [], room, 0).block };
}

/** Déplacé, il s'aligne comme une table, et ses côtés se collent aux murs. */
export function movedBlock(
  block: SeatingBlock,
  to: FloorPoint,
  others: readonly Footprint[],
  room: FloorSize,
  reachCm: number,
): { readonly block: SeatingBlock; readonly guides: readonly Guide[] } {
  const rounded = reachCm > 0 ? { xCm: snapped(to.xCm), yCm: snapped(to.yCm) } : to;
  const { point, guides } = alignedAt(
    blockFootprint(block),
    rounded,
    [...others, wallsOf(room)],
    room,
    reachCm,
  );
  return { block: { ...block, ...point }, guides };
}

/** L'espace entier : ses bords sont des lignes à suivre comme les autres. */
function wallsOf({ widthCm, lengthCm }: FloorSize): Footprint {
  return {
    shape: "rectangle",
    xCm: widthCm / 2,
    yCm: lengthCm / 2,
    widthCm,
    lengthCm,
    rotationDeg: 0,
  };
}

function snapped(value: number): number {
  return Math.round(value / SNAP_CM) * SNAP_CM;
}

/** Un coin tiré : le coin d'en face ne bouge pas, quelle que soit la rotation. */
export function resizedBlock(
  block: SeatingBlock,
  corner: Corner,
  wanted: FloorPoint,
  room: FloorSize,
  snaps: boolean,
): SeatingBlock {
  const frame = asTable(block);
  const inside = {
    xCm: Math.min(Math.max(wanted.xCm, 0), room.widthCm),
    yCm: Math.min(Math.max(wanted.yCm, 0), room.lengthCm),
  };
  const pulled = localTo(frame, inside);
  const side = (reached: number, half: number): number => {
    const cm = reached + half;
    const kept = snaps ? snapped(cm) : Math.round(cm);
    return Math.min(Math.max(kept, MIN_SIDE_CM), MAX_SIDE_CM);
  };
  const widthCm = side(corner.x * pulled.xCm, block.widthCm / 2);
  const lengthCm = side(corner.y * pulled.yCm, block.lengthCm / 2);
  const centre = placed(frame, {
    xCm: (corner.x * (widthCm - block.widthCm)) / 2,
    yCm: (corner.y * (lengthCm - block.lengthCm)) / 2,
  });
  return {
    ...block,
    widthCm,
    lengthCm,
    xCm: Math.round(centre.xCm),
    yCm: Math.round(centre.yCm),
  };
}

/** Tourné vers le pointeur, tenu au-dessus de lui. */
export function turnedBlock(
  block: SeatingBlock,
  towards: FloorPoint,
  snaps: boolean,
): SeatingBlock {
  const angle = (Math.atan2(towards.yCm - block.yCm, towards.xCm - block.xCm) * 180) / Math.PI + 90;
  const step = Math.round(angle / TURN_STEP_DEG) * TURN_STEP_DEG;
  const kept = snaps && Math.abs(step - angle) <= TURN_REACH_DEG ? step : Math.round(angle);
  return { ...block, rotationDeg: ((kept % 360) + 360) % 360 };
}

/** Du repère de l'objet à celui de la salle. */
export function onBlock(block: SeatingBlock, point: FloorPoint): FloorPoint {
  return placed(asTable(block), point);
}

function asTable(block: SeatingBlock): Footprint {
  return blockFootprint(block);
}

/** Les champs du contrat, dans un ordre fixe. */
export function blockOf(block: SeatingBlock): SeatingBlock {
  const { number, kind, name, xCm, yCm, widthCm, lengthCm, rotationDeg } = block;
  return { number, kind, name, xCm, yCm, widthCm, lengthCm, rotationDeg };
}

/** Une table sur un bar ne tient pas ; dans une zone, elle gêne. Les deux se signalent. */
export function blockWarnings(
  blocks: readonly SeatingBlock[],
  tables: readonly SeatingTableLayout[],
): readonly LayoutWarning[] {
  return blocks.flatMap((block) => {
    const touched = tables
      .filter((table) => overlaps(blockFootprint(block), withChairs(table)))
      .map(({ number }) => number);
    if (touched.length === 0) {
      return [];
    }
    const several = touched.length > 1;
    const names = `${several ? "Les tables" : "La table"} ${touched.join(", ")}`;
    const verb =
      block.kind === "zone"
        ? several
          ? "empiètent sur"
          : "empiète sur"
        : several
          ? "touchent"
          : "touche";
    return [
      {
        numbers: new Set(touched),
        message: `${names} ${verb} « ${blockName(block)} », chaises comprises.`,
      },
    ];
  });
}
