import type {
  SeatingBlock,
  SeatingBlockArm,
  SeatingBlockKind,
  SeatingBlockTexture,
  SeatingOutlineNode,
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
  nodesOf,
  straightPieces,
  withArm,
} from "./block-outline";
import { bentSide, recentred, scaledNodes, sideMiddle } from "./free-outline";
import { type LayoutWarning, withChairs } from "./room-draft";
import { roundNodes, type RoundShape, roundShapeOf } from "./round-shapes";

export const BLOCK_LABELS: Readonly<Record<SeatingBlockKind, string>> = {
  bar: "Bar",
  furniture: "Meuble",
  zone: "Zone à garder libre",
  closed: "Zone non concernée",
};
/** Sur le plan, avec le numéro. */
const SHORT_LABELS: Readonly<Record<SeatingBlockKind, string>> = {
  bar: "Bar",
  furniture: "Meuble",
  zone: "Zone",
  closed: "Non concernée",
};
/** Chaque nature se reconnaît sans la couleur. */
const NEW_TEXTURES: Readonly<Record<SeatingBlockKind, SeatingBlockTexture>> = {
  bar: "plain",
  furniture: "plain",
  zone: "hatching",
  closed: "grid",
};
export const BLOCK_OPTIONS = (["bar", "furniture", "zone", "closed"] as const).map((value) => ({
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
  closed: { widthCm: 300, lengthCm: 300 },
};
/** Une scène a son nom : son genre, « Meuble », ne le dirait pas. */
export const ROUND_BLOCKS = {
  roundbar: { name: "", kind: "bar", shape: "round", size: { widthCm: 250, lengthCm: 250 } },
  halfstage: {
    name: "Scène",
    kind: "furniture",
    shape: "half",
    size: { widthCm: 400, lengthCm: 200 },
  },
  roundzone: { name: "", kind: "zone", shape: "round", size: { widthCm: 400, lengthCm: 400 } },
} as const satisfies Readonly<
  Record<
    string,
    {
      readonly name: string;
      readonly kind: SeatingBlockKind;
      readonly shape: RoundShape;
      readonly size: FloorSize;
    }
  >
>;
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
  return name.trim() === "" ? `${SHORT_LABELS[kind]} ${number}` : name;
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
    texture: NEW_TEXTURES[kind],
    outline: [],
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

/** Aux nouvelles dimensions : un contour libre s'étire, des branches s'ajustent. */
export function sized(block: SeatingBlock, widthCm: number, lengthCm: number): SeatingBlock {
  if (block.outline.length === 0) {
    return fittedArms({ ...block, widthCm, lengthCm });
  }
  // Un rond se redessine : l'étirer d'arrondi en arrondi finirait par le déformer.
  const round = roundShapeOf(block.outline, block);
  if (round !== null) {
    return { ...block, widthCm, lengthCm, outline: roundNodes(round, { widthCm, lengthCm }) };
  }
  const outline = scaledNodes(block.outline, widthCm / block.widthCm, lengthCm / block.lengthCm);
  return { ...block, widthCm, lengthCm, outline };
}

/** Le bloc sous ce contour : son centre et ses dimensions suivent, le dessin ne bouge pas. */
export function outlined(
  block: SeatingBlock,
  outline: readonly SeatingOutlineNode[],
): SeatingBlock {
  const { nodes, shift, widthCm, lengthCm } = recentred(outline);
  const centre = placed(frameOf(block), shift);
  return {
    ...block,
    leftArm: null,
    rightArm: null,
    outline: nodes,
    xCm: Math.round(centre.xCm),
    yCm: Math.round(centre.yCm),
    widthCm: Math.max(widthCm, MIN_SIDE_CM),
    lengthCm: Math.max(lengthCm, MIN_SIDE_CM),
  };
}

/** Le même dessin, dont chaque point et chaque côté se tire. */
export function freed(block: SeatingBlock): SeatingBlock {
  return outlined(block, nodesOf(block));
}

/** Le bloc, à la même place et aux mêmes dimensions, en rond ou en demi-rond. */
export function rounded(block: SeatingBlock, shape: RoundShape): SeatingBlock {
  return { ...block, leftArm: null, rightArm: null, outline: roundNodes(shape, block) };
}

/** Ce qui se pose rond d'emblée ; le reste s'arrondit dans ses réglages. */
export function newRound(
  { name, kind, shape, size }: (typeof ROUND_BLOCKS)[keyof typeof ROUND_BLOCKS],
  at: FloorPoint,
  room: FloorSize,
  blocks: readonly SeatingBlock[],
): SeatingBlock {
  const widthCm = Math.min(size.widthCm, room.widthCm);
  const lengthCm = Math.min(size.lengthCm, room.lengthCm);
  const drawn = { ...newBlock(kind, at, room, blocks), name, widthCm, lengthCm };
  return movedBlock(rounded(drawn, shape), at, [], room, 0).block;
}

/** Un bar en arc : la forme courbe la plus demandée, prête à reprendre. */
export function curvedBar(at: FloorPoint, room: FloorSize, blocks: readonly SeatingBlock[]) {
  const bar = newBlock("bar", at, room, blocks);
  const rise = bar.widthCm / 5;
  const sides = [1, 3].reduce<readonly SeatingOutlineNode[]>((nodes, side) => {
    const middle = sideMiddle(nodes, side) ?? { xCm: 0, yCm: 0 };
    return bentSide(nodes, side, { xCm: middle.xCm, yCm: middle.yCm - rise }, 0);
  }, nodesOf(bar));
  const curved = outlined(bar, sides);
  return movedBlock(curved, at, [], room, 0).block;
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
  const fitted = sized(block, widthCm, lengthCm);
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
    outline: block.outline.map((node) => ({
      xCm: node.xCm,
      yCm: node.yCm,
      inXCm: node.inXCm,
      inYCm: node.inYCm,
      outXCm: node.outXCm,
      outYCm: node.outYCm,
    })),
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
      block.kind === "zone" || block.kind === "closed"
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
