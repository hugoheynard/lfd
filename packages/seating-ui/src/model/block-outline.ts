import type { SeatingBlock, SeatingBlockArm } from "@lfd/backoffice-contracts";

import { type FloorPoint, type Footprint, meetsPolygon, placed } from "./geometry";

export const ARM_ANGLE = { min: 45, max: 170 } as const;
/** Ce qu'une branche garde au-delà du creux du L. */
const SPARE_CM = 10;
/** À 90°, la tangente ne tombe pas juste : un milliardième ne coûte pas un centimètre. */
const ROUNDING_CM = 1e-6;

export type ArmSide = "left" | "right";

/** Un bout du bloc, dans son repère : le centre de son corps est l'origine. */
interface Bout {
  readonly outer: FloorPoint;
  readonly inner: FloorPoint;
  /** Le bout libre de sa branche ; `null` : le bloc s'arrête droit. */
  readonly tip: { readonly outer: FloorPoint; readonly inner: FloorPoint } | null;
}

export function armAt(block: SeatingBlock, side: ArmSide): SeatingBlockArm | null {
  return side === "left" ? block.leftArm : block.rightArm;
}

export function withArm(
  block: SeatingBlock,
  side: ArmSide,
  arm: SeatingBlockArm | null,
): SeatingBlock {
  return side === "left" ? { ...block, leftArm: arm } : { ...block, rightArm: arm };
}

function halfTan(angleDeg: number): number {
  return Math.tan((angleDeg * Math.PI) / 360);
}

function boutOf(block: SeatingBlock, side: ArmSide): Bout {
  const [x, y] = [block.widthCm / 2, block.lengthCm / 2];
  // Pensé à droite ; à gauche, c'est le même en miroir.
  const mirror = side === "left" ? -1 : 1;
  const at = (px: number, py: number): FloorPoint => ({ xCm: mirror * px, yCm: py });
  const arm = armAt(block, side);
  if (arm === null) {
    return { outer: at(x, -y), inner: at(x, y), tip: null };
  }
  const angle = (arm.angleDeg * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [tipX, tipY] = [x - cos * arm.lengthCm, -y + sin * arm.lengthCm];
  return {
    outer: at(x, -y),
    inner: at(x - block.lengthCm / halfTan(arm.angleDeg), y),
    tip: {
      outer: at(tipX, tipY),
      inner: at(tipX - sin * block.lengthCm, tipY - cos * block.lengthCm),
    },
  };
}

/** Le contour à dessiner, coins arrondis compris. */
export function blockPath(block: SeatingBlock): string {
  const [left, right] = [boutOf(block, "left"), boutOf(block, "right")];
  // Dans le sens des aiguilles d'une montre, en partant du coin gauche.
  const rightSide = sideOf(right, block.rightArm, left, block.lengthCm);
  const leftSide = sideOf(left, block.leftArm, right, block.lengthCm).reverse();
  const steps = [...rightSide, ...leftSide];
  const drawn = steps.map(({ at, from, to, radiusCm, angleDeg, hollow }, index) => {
    // Le côté gauche se parcourt à rebours : on entre par où l'autre sort.
    const [enter, leave] = index < rightSide.length ? [from, to] : [to, from];
    if (radiusCm <= 0) {
      return text(at);
    }
    const pull = radiusCm / halfTan(angleDeg);
    const [a, b] = [towards(at, enter, pull), towards(at, leave, pull)];
    return `${text(a)}A${radiusCm} ${radiusCm} 0 0 ${hollow ? 0 : 1} ${text(b)}`;
  });
  return `M${drawn.join("L")}Z`;
}

interface Turn {
  readonly at: FloorPoint;
  readonly from: FloorPoint;
  readonly to: FloorPoint;
  readonly radiusCm: number;
  readonly angleDeg: number;
  /** Le creux tourne dans l'autre sens. */
  readonly hollow: boolean;
}

/** Les coins d'un bout, de l'extérieur du corps à son intérieur. */
function sideOf(
  { outer, inner, tip }: Bout,
  arm: SeatingBlockArm | null,
  other: Bout,
  depthCm: number,
): Turn[] {
  const sharp = (at: FloorPoint): Turn => ({
    at,
    from: at,
    to: at,
    radiusCm: 0,
    angleDeg: 90,
    hollow: false,
  });
  if (arm === null || tip === null) {
    return [sharp(outer), sharp(inner)];
  }
  const { angleDeg, radiusCm } = arm;
  return [
    { at: outer, from: other.outer, to: tip.outer, radiusCm, angleDeg, hollow: false },
    sharp(tip.outer),
    sharp(tip.inner),
    // Le creux suit l'arrondi : la profondeur reste la même dans le tournant.
    {
      at: inner,
      from: tip.inner,
      to: other.inner,
      radiusCm: radiusCm - depthCm,
      angleDeg,
      hollow: true,
    },
  ];
}

function towards(from: FloorPoint, to: FloorPoint, cm: number): FloorPoint {
  const length = Math.hypot(to.xCm - from.xCm, to.yCm - from.yCm);
  const part = length === 0 ? 0 : cm / length;
  return {
    xCm: from.xCm + (to.xCm - from.xCm) * part,
    yCm: from.yCm + (to.yCm - from.yCm) * part,
  };
}

function text({ xCm, yCm }: FloorPoint): string {
  return `${Math.round(xCm * 100) / 100} ${Math.round(yCm * 100) / 100}`;
}

/** Ses morceaux sans creux, dans la salle : un, ou un par branche. */
function piecesOf(block: SeatingBlock): readonly (readonly FloorPoint[])[] {
  const [left, right] = [boutOf(block, "left"), boutOf(block, "right")];
  const arms = [left, right].flatMap(({ outer, inner, tip }) =>
    tip === null ? [] : [[outer, tip.outer, tip.inner, inner]],
  );
  const frame = frameOf(block);
  return [[left.outer, right.outer, right.inner, left.inner], ...arms].map((piece) =>
    piece.map((point) => placed(frame, point)),
  );
}

export function frameOf({ xCm, yCm, widthCm, lengthCm, rotationDeg }: SeatingBlock): Footprint {
  return { shape: "rectangle", xCm, yCm, widthCm, lengthCm, rotationDeg };
}

/** L'objet touche-t-il le bloc ? Le creux d'un L ou d'un U est libre. */
export function meetsBlock(block: SeatingBlock, other: Footprint): boolean {
  return piecesOf(block).some((piece) => meetsPolygon(piece, other));
}

/** Le rectangle droit qui l'entoure, dans la salle. */
export function blockBounds(block: SeatingBlock): Footprint {
  return boundsOf(piecesOf(block).flat());
}

/** Ses branches droites, chacune dans son rectangle : ce sur quoi s'aligner. */
export function straightPieces(block: SeatingBlock): readonly Footprint[] {
  const square = [block.leftArm, block.rightArm].every((arm) => (arm?.angleDeg ?? 90) === 90);
  return block.rotationDeg % 90 === 0 && square ? piecesOf(block).map(boundsOf) : [];
}

function boundsOf(points: readonly FloorPoint[]): Footprint {
  const [xs, ys] = [points.map(({ xCm }) => xCm), points.map(({ yCm }) => yCm)];
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  return {
    shape: "rectangle",
    xCm: (left + right) / 2,
    yCm: (top + bottom) / 2,
    widthCm: right - left,
    lengthCm: bottom - top,
    rotationDeg: 0,
  };
}

/** Le milieu du bout d'une branche, dans la salle ; `null` : pas de branche de ce côté. */
export function armEnd(block: SeatingBlock, side: ArmSide): FloorPoint | null {
  const { tip } = boutOf(block, side);
  return tip === null
    ? null
    : placed(frameOf(block), {
        xCm: (tip.outer.xCm + tip.inner.xCm) / 2,
        yCm: (tip.outer.yCm + tip.inner.yCm) / 2,
      });
}

/** Un corps et des branches assez longs pour les angles, des arrondis qui y tiennent. */
export function fittedArms(block: SeatingBlock): SeatingBlock {
  const arms = [block.leftArm, block.rightArm].map((arm) => {
    if (arm === null) {
      return null;
    }
    const angleDeg = Math.min(Math.max(Math.round(arm.angleDeg), ARM_ANGLE.min), ARM_ANGLE.max);
    const shortest = Math.ceil(block.lengthCm / halfTan(angleDeg) - ROUNDING_CM) + SPARE_CM;
    return { ...arm, angleDeg, shortest, lengthCm: Math.max(arm.lengthCm, shortest) };
  });
  const held = arms.filter((arm) => arm !== null);
  const widthCm = Math.max(
    block.widthCm,
    held.reduce((sum, { shortest }) => sum + shortest, 0),
  );
  const [leftArm = null, rightArm = null] = arms.map((arm) => {
    if (arm === null) {
      return null;
    }
    const { lengthCm, angleDeg } = arm;
    // Deux coins se partagent le corps.
    const share = Math.min(widthCm / held.length, lengthCm);
    const roundest = Math.floor(share * halfTan(angleDeg) + ROUNDING_CM);
    return { lengthCm, angleDeg, radiusCm: Math.min(Math.max(arm.radiusCm, 0), roundest) };
  });
  return { ...block, widthCm, leftArm, rightArm };
}
