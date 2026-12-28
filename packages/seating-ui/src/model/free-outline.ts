import type { SeatingOutlineNode } from "@lfd/backoffice-contracts";

import type { FloorPoint } from "./geometry";

/** Une poignée sans longueur : de ce côté, le contour part droit. */
export const STRAIGHT: FloorPoint = { xCm: 0, yCm: 0 };
export const MIN_NODES = 3;
export const MAX_NODES = 60;
/** En combien de traits une courbe se mesure. */
const SAMPLES = 16;
/** Sans alignement proche, un point se pose sur ce pas. */
const SNAP_CM = 5;

export type HandleSide = "in" | "out";

export function nodeAt(
  at: FloorPoint,
  entering: FloorPoint = STRAIGHT,
  leaving: FloorPoint = STRAIGHT,
): SeatingOutlineNode {
  return {
    xCm: Math.round(at.xCm),
    yCm: Math.round(at.yCm),
    inXCm: Math.round(entering.xCm),
    inYCm: Math.round(entering.yCm),
    outXCm: Math.round(leaving.xCm),
    outYCm: Math.round(leaving.yCm),
  };
}

export function anchorOf({ xCm, yCm }: SeatingOutlineNode): FloorPoint {
  return { xCm, yCm };
}

function pullOf(node: SeatingOutlineNode, side: HandleSide): FloorPoint {
  return side === "in"
    ? { xCm: node.inXCm, yCm: node.inYCm }
    : { xCm: node.outXCm, yCm: node.outYCm };
}

/** Le bout d'une poignée ; `null` : elle n'a pas de longueur. */
export function handleOf(node: SeatingOutlineNode, side: HandleSide): FloorPoint | null {
  const pull = pullOf(node, side);
  return isStraight(pull) ? null : plus(anchorOf(node), pull);
}

function isStraight({ xCm, yCm }: FloorPoint): boolean {
  return xCm === 0 && yCm === 0;
}

function plus(a: FloorPoint, b: FloorPoint, times = 1): FloorPoint {
  return { xCm: a.xCm + b.xCm * times, yCm: a.yCm + b.yCm * times };
}

function between(from: FloorPoint, to: FloorPoint): FloorPoint {
  return plus(to, from, -1);
}

/** Les quatre points de la courbe qui part de ce point. */
type Curve = readonly [FloorPoint, FloorPoint, FloorPoint, FloorPoint];

function curveFrom(nodes: readonly SeatingOutlineNode[], index: number): Curve | null {
  const node = nodes[index];
  const next = nodes[(index + 1) % nodes.length];
  if (node === undefined || next === undefined) {
    return null;
  }
  const [from, to] = [anchorOf(node), anchorOf(next)];
  return [from, plus(from, pullOf(node, "out")), plus(to, pullOf(next, "in")), to];
}

function onCurve([a, b, c, d]: Curve, t: number): FloorPoint {
  const u = 1 - t;
  const mix = (pick: (point: FloorPoint) => number): number =>
    u ** 3 * pick(a) + 3 * u * u * t * pick(b) + 3 * u * t * t * pick(c) + t ** 3 * pick(d);
  return { xCm: mix(({ xCm }) => xCm), yCm: mix(({ yCm }) => yCm) };
}

function isLine([a, b, c, d]: Curve): boolean {
  return isStraight(between(a, b)) && isStraight(between(c, d));
}

export function outlinePath(nodes: readonly SeatingOutlineNode[]): string {
  const text = ({ xCm, yCm }: FloorPoint): string => `${xCm} ${yCm}`;
  const [first] = nodes;
  if (first === undefined) {
    return "";
  }
  const steps = nodes.map((_, index) => {
    const curve = curveFrom(nodes, index);
    if (curve === null) {
      return "";
    }
    const [, b, c, d] = curve;
    return isLine(curve) ? `L${text(d)}` : `C${text(b)} ${text(c)} ${text(d)}`;
  });
  return `M${text(anchorOf(first))}${steps.join("")}Z`;
}

/** Le contour en points rapprochés : ce qu'on mesure et ce qu'on compare aux tables. */
export function sampled(nodes: readonly SeatingOutlineNode[]): readonly FloorPoint[] {
  return nodes.flatMap((_, index) => {
    const curve = curveFrom(nodes, index);
    if (curve === null) {
      return [];
    }
    return isLine(curve)
      ? [curve[0]]
      : Array.from({ length: SAMPLES }, (__, step) => onCurve(curve, step / SAMPLES));
  });
}

/** Le milieu du côté qui part de ce point : là où on le prend pour le courber. */
export function sideMiddle(nodes: readonly SeatingOutlineNode[], index: number): FloorPoint | null {
  const curve = curveFrom(nodes, index);
  return curve === null ? null : onCurve(curve, 0.5);
}

function replaced(
  nodes: readonly SeatingOutlineNode[],
  index: number,
  change: (node: SeatingOutlineNode) => SeatingOutlineNode,
): readonly SeatingOutlineNode[] {
  return nodes.map((node, rank) => (rank === index ? change(node) : node));
}

/** Un point déplacé emporte ses poignées ; près de l'aplomb d'un autre, il s'y aligne. */
export function movedNode(
  nodes: readonly SeatingOutlineNode[],
  index: number,
  wanted: FloorPoint,
  reachCm: number,
): readonly SeatingOutlineNode[] {
  const others = nodes.filter((_, rank) => rank !== index);
  const along = (value: number, lines: readonly number[]): number => {
    if (reachCm <= 0) {
      return value;
    }
    const [nearest] = lines
      .filter((line) => Math.abs(line - value) <= reachCm)
      .sort((a, b) => Math.abs(a - value) - Math.abs(b - value));
    return nearest ?? Math.round(value / SNAP_CM) * SNAP_CM;
  };
  const at = {
    xCm: along(
      wanted.xCm,
      others.map(({ xCm }) => xCm),
    ),
    yCm: along(
      wanted.yCm,
      others.map(({ yCm }) => yCm),
    ),
  };
  return replaced(nodes, index, (node) => nodeAt(at, pullOf(node, "in"), pullOf(node, "out")));
}

/** Les deux poignées d'un point doux sont sur la même droite. */
export function isSmooth(node: SeatingOutlineNode): boolean {
  const [a, b] = [pullOf(node, "in"), pullOf(node, "out")];
  if (isStraight(a) || isStraight(b)) {
    return false;
  }
  const [cross, dot] = [a.xCm * b.yCm - a.yCm * b.xCm, a.xCm * b.xCm + a.yCm * b.yCm];
  return dot < 0 && Math.abs(cross) <= 0.05 * Math.abs(dot);
}

/** @param breaks la poignée d'en face ne suit pas : le point devient un angle. */
export function movedHandle(
  nodes: readonly SeatingOutlineNode[],
  index: number,
  side: HandleSide,
  wanted: FloorPoint,
  breaks: boolean,
): readonly SeatingOutlineNode[] {
  return replaced(nodes, index, (node) => {
    const pull = between(anchorOf(node), wanted);
    const facing = pullOf(node, side === "in" ? "out" : "in");
    const length = Math.hypot(pull.xCm, pull.yCm);
    const kept =
      breaks || !isSmooth(node) || length === 0
        ? facing
        : plus(STRAIGHT, pull, -Math.hypot(facing.xCm, facing.yCm) / length);
    return side === "in" ? nodeAt(anchorOf(node), pull, kept) : nodeAt(anchorOf(node), kept, pull);
  });
}

/** Un côté tiré par son milieu : la courbe passe où on la mène ; près de la corde, droite. */
export function bentSide(
  nodes: readonly SeatingOutlineNode[],
  index: number,
  wanted: FloorPoint,
  reachCm: number,
): readonly SeatingOutlineNode[] {
  const curve = curveFrom(nodes, index);
  if (curve === null) {
    return nodes;
  }
  const [from, , , to] = curve;
  const chord = between(from, to);
  const straightens = Math.hypot(
    wanted.xCm - from.xCm - chord.xCm / 2,
    wanted.yCm - from.yCm - chord.yCm / 2,
  );
  const [leaving, entering] = straightens <= reachCm ? [STRAIGHT, STRAIGHT] : bow(curve, wanted);
  const next = (index + 1) % nodes.length;
  return nodes.map((node, rank) => {
    if (rank === index) {
      return nodeAt(anchorOf(node), pullOf(node, "in"), leaving);
    }
    return rank === next ? nodeAt(anchorOf(node), entering, pullOf(node, "out")) : node;
  });
}

/** Les poignées qui font passer le milieu de la courbe par ce point. */
function bow(curve: Curve, wanted: FloorPoint): readonly [FloorPoint, FloorPoint] {
  const [from, b, c, to] = curve;
  const third = plus(STRAIGHT, between(from, to), 1 / 3);
  const [out, entering] = isLine(curve)
    ? [third, plus(STRAIGHT, third, -1)]
    : [between(from, b), between(to, c)];
  const shift = between(onCurve(curve, 0.5), wanted);
  return [plus(out, shift, 4 / 3), plus(entering, shift, 4 / 3)];
}

/** Un point de plus au milieu du côté, sans changer le dessin. */
export function splitSide(
  nodes: readonly SeatingOutlineNode[],
  index: number,
): readonly SeatingOutlineNode[] {
  const curve = curveFrom(nodes, index);
  if (curve === null || nodes.length >= MAX_NODES) {
    return nodes;
  }
  const half = (a: FloorPoint, b: FloorPoint): FloorPoint => plus(a, between(a, b), 0.5);
  const [a, b, c, d] = curve;
  const [ab, bc, cd] = [half(a, b), half(b, c), half(c, d)];
  const [abc, bcd] = [half(ab, bc), half(bc, cd)];
  const middle = half(abc, bcd);
  const added = isLine(curve)
    ? nodeAt(middle)
    : nodeAt(middle, between(middle, abc), between(middle, bcd));
  const next = (index + 1) % nodes.length;
  const kept = nodes.map((node, rank) => {
    if (isLine(curve)) {
      return node;
    }
    if (rank === index) {
      return nodeAt(a, pullOf(node, "in"), between(a, ab));
    }
    return rank === next ? nodeAt(d, between(d, cd), pullOf(node, "out")) : node;
  });
  return [...kept.slice(0, index + 1), added, ...kept.slice(index + 1)];
}

/** Il en reste toujours assez pour enfermer quelque chose. */
export function withoutNode(
  nodes: readonly SeatingOutlineNode[],
  index: number,
): readonly SeatingOutlineNode[] {
  return nodes.length <= MIN_NODES ? nodes : nodes.filter((_, rank) => rank !== index);
}

/** Doux : ses poignées suivent la direction de ses voisins. Vif : il n'en a plus. */
export function softened(
  nodes: readonly SeatingOutlineNode[],
  index: number,
  smooth: boolean,
): readonly SeatingOutlineNode[] {
  const before = nodes[(index - 1 + nodes.length) % nodes.length];
  const after = nodes[(index + 1) % nodes.length];
  if (before === undefined || after === undefined) {
    return nodes;
  }
  const way = between(anchorOf(before), anchorOf(after));
  return replaced(nodes, index, (node) =>
    smooth
      ? nodeAt(anchorOf(node), plus(STRAIGHT, way, -1 / 6), plus(STRAIGHT, way, 1 / 6))
      : nodeAt(anchorOf(node)),
  );
}

export function scaledNodes(
  nodes: readonly SeatingOutlineNode[],
  x: number,
  y: number,
): readonly SeatingOutlineNode[] {
  const scaled = (point: FloorPoint): FloorPoint => ({ xCm: point.xCm * x, yCm: point.yCm * y });
  return nodes.map((node) =>
    nodeAt(scaled(anchorOf(node)), scaled(pullOf(node, "in")), scaled(pullOf(node, "out"))),
  );
}

/** Le contour recentré, son rectangle, et de combien son centre a bougé. */
export function recentred(nodes: readonly SeatingOutlineNode[]): {
  readonly nodes: readonly SeatingOutlineNode[];
  readonly shift: FloorPoint;
  readonly widthCm: number;
  readonly lengthCm: number;
} {
  const points = sampled(nodes);
  const [xs, ys] = [points.map(({ xCm }) => xCm), points.map(({ yCm }) => yCm)];
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const shift = { xCm: Math.round((left + right) / 2), yCm: Math.round((top + bottom) / 2) };
  return {
    nodes: nodes.map((node) =>
      nodeAt(between(shift, anchorOf(node)), pullOf(node, "in"), pullOf(node, "out")),
    ),
    shift,
    widthCm: Math.round(right - left),
    lengthCm: Math.round(bottom - top),
  };
}
