import type {
  SeatingBlock,
  SeatingBlockArm,
  SeatingBlockKind,
  SeatingBlockTexture,
  SeatingTableLayout,
} from "@lfd/backoffice-contracts";

import { alignedAt, type Guide } from "./alignment";
import {
  type FloorPoint,
  type FloorSize,
  type Footprint,
  localTo,
  placed,
  sticksOut,
} from "./geometry";
import {
  armAt,
  type ArmSide,
  blockBounds,
  fittedArms,
  frameOf,
  meetsBlock,
  straightPieces,
  withArm,
} from "./block-outline";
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

export const TEXTURE_OPTIONS: readonly {
  readonly value: SeatingBlockTexture;
  readonly label: string;
}[] = [
  { value: "plain", label: "Uni" },
  { value: "dots", label: "Points" },
  { value: "stripes", label: "Barres" },
  { value: "hatching", label: "Hachures" },
  { value: "grid", label: "Quadrillage" },
];

const NEW_BLOCKS: Readonly<Record<SeatingBlockKind, FloorSize>> = {
  bar: { widthCm: 300, lengthCm: 70 },
  furniture: { widthCm: 120, lengthCm: 60 },
  zone: { widthCm: 300, lengthCm: 200 },
};
/** La branche d'un L ou d'un U neuf. */
export const NEW_ARM: SeatingBlockArm = {
  lengthCm: 200,
  angleDeg: 90,
  radiusCm: 0,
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

/** Droits et pleins, ils servent de repère et de butée ; une zone laisse passer. */
export function solidFootprints(blocks: readonly SeatingBlock[]): readonly Footprint[] {
  return blocks.filter(({ kind }) => kind !== "zone").flatMap(straightPieces);
}

export function newBlock(
  kind: SeatingBlockKind,
  at: FloorPoint,
  room: FloorSize,
  blocks: readonly SeatingBlock[],
  arms: readonly ArmSide[] = [],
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
    leftArm: arms.includes("left") ? NEW_ARM : null,
    rightArm: arms.includes("right") ? NEW_ARM : null,
    // Une zone se reconnaît sans la couleur : son sol est hachuré.
    texture: kind === "zone" ? "hatching" : "plain",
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
  // C'est tout le bloc qui s'aligne et reste entre les murs, branches comprises.
  const bounds = blockBounds(block);
  const [dx, dy] = [bounds.xCm - block.xCm, bounds.yCm - block.yCm];
  const { point, guides } = alignedAt(
    bounds,
    { xCm: rounded.xCm + dx, yCm: rounded.yCm + dy },
    [...others, wallsOf(room)],
    room,
    reachCm,
  );
  return {
    block: { ...block, xCm: Math.round(point.xCm - dx), yCm: Math.round(point.yCm - dy) },
    guides,
  };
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
  const frame = frameOf(block);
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
  const fitted = fittedArms({ ...block, widthCm, lengthCm });
  const centre = placed(frame, {
    xCm: (corner.x * (fitted.widthCm - block.widthCm)) / 2,
    yCm: (corner.y * (fitted.lengthCm - block.lengthCm)) / 2,
  });
  return {
    ...fitted,
    xCm: Math.round(centre.xCm),
    yCm: Math.round(centre.yCm),
  };
}

/** Le bout d'une branche tiré : sa longueur et son angle suivent. */
export function bentBlock(
  block: SeatingBlock,
  side: ArmSide,
  wanted: FloorPoint,
  snaps: boolean,
): SeatingBlock {
  const arm = armAt(block, side);
  if (arm === null) {
    return block;
  }
  const pulled = localTo(frameOf(block), wanted);
  // Pensé à droite ; à gauche, c'est le même en miroir. On tire le milieu du bout.
  const half = block.lengthCm / 2;
  const [x, y] = [(side === "left" ? -1 : 1) * pulled.xCm - block.widthCm / 2, pulled.yCm + half];
  const reach = Math.hypot(x, y);
  const lengthCm = Math.sqrt(Math.max(reach * reach - half * half, 0));
  const angle = ((Math.atan2(y, -x) + Math.atan2(half, lengthCm)) * 180) / Math.PI;
  return fittedArms(
    withArm(block, side, {
      ...arm,
      lengthCm: snaps ? snapped(lengthCm) : Math.round(lengthCm),
      angleDeg: stepped(angle, snaps),
    }),
  );
}

function stepped(angle: number, snaps: boolean): number {
  const step = Math.round(angle / TURN_STEP_DEG) * TURN_STEP_DEG;
  return snaps && Math.abs(step - angle) <= TURN_REACH_DEG ? step : Math.round(angle);
}

/** Tourné vers le pointeur, tenu au-dessus de lui. */
export function turnedBlock(
  block: SeatingBlock,
  towards: FloorPoint,
  snaps: boolean,
): SeatingBlock {
  const angle = (Math.atan2(towards.yCm - block.yCm, towards.xCm - block.xCm) * 180) / Math.PI + 90;
  const kept = stepped(angle, snaps);
  return { ...block, rotationDeg: ((kept % 360) + 360) % 360 };
}

/** Du repère de l'objet à celui de la salle. */
export function onBlock(block: SeatingBlock, point: FloorPoint): FloorPoint {
  return placed(frameOf(block), point);
}

/** Les champs du contrat, dans un ordre fixe. */
export function blockOf(block: SeatingBlock): SeatingBlock {
  const { number, kind, name, xCm, yCm, widthCm, lengthCm, rotationDeg, texture } = block;
  const [leftArm, rightArm] = [armOf(block.leftArm), armOf(block.rightArm)];
  return {
    number,
    kind,
    name,
    xCm,
    yCm,
    widthCm,
    lengthCm,
    rotationDeg,
    leftArm,
    rightArm,
    texture,
  };
}

function armOf(arm: SeatingBlockArm | null): SeatingBlockArm | null {
  return arm === null
    ? null
    : { lengthCm: arm.lengthCm, angleDeg: arm.angleDeg, radiusCm: arm.radiusCm };
}

/** Une table sur un bar ne tient pas ; dans une zone, elle gêne. Les deux se signalent. */
export function blockWarnings(
  blocks: readonly SeatingBlock[],
  tables: readonly SeatingTableLayout[],
  room: FloorSize,
): readonly LayoutWarning[] {
  return blocks.flatMap((block) => {
    const touched = tables
      .filter((table) => meetsBlock(block, withChairs(table)))
      .map(({ number }) => number);
    const out = sticksOut(blockBounds(block), room)
      ? [{ numbers: new Set<number>(), message: `« ${blockName(block)} » dépasse de l’espace.` }]
      : [];
    if (touched.length === 0) {
      return out;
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
      ...out,
      {
        numbers: new Set(touched),
        message: `${names} ${verb} « ${blockName(block)} », chaises comprises.`,
      },
    ];
  });
}
