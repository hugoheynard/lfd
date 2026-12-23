import type { SeatingTableFurniture, SeatingTableLayout } from "@lfd/backoffice-contracts";

/** Un point de la salle, en centimètres depuis son coin en haut à gauche. */
export interface FloorPoint {
  readonly xCm: number;
  readonly yCm: number;
}

export interface FloorSize {
  readonly widthCm: number;
  readonly lengthCm: number;
}

/** Une table à dessiner. `key` la désigne à l'écran, même quand son numéro change. */
export interface FloorTable extends SeatingTableLayout {
  readonly key: string;
}

/** Ce qu'un objet prend au sol, quel qu'il soit. */
export type Footprint = Pick<
  SeatingTableLayout,
  "shape" | "xCm" | "yCm" | "widthCm" | "lengthCm" | "rotationDeg"
>;

/** Une chaise et son numéro de place. */
export interface Chair extends FloorPoint {
  readonly number: number;
}

/** Le diamètre dessiné d'une chaise. */
export const CHAIR_CM = 44;
/** Du bord de la table au centre de la chaise. */
const CHAIR_OFFSET_CM = 26;
/** Ce que la table occupe avec ses chaises, au-delà de son bord. */
export const CHAIR_REACH_CM = CHAIR_OFFSET_CM + CHAIR_CM / 2;
/** Deux tables qui se touchent bord à bord ne se chevauchent pas. */
const TOUCH_CM = 0.5;

/**
 * Les chaises d'une table, dans le sens des aiguilles d'une montre depuis le
 * haut : la dernière touche donc la première, ce que le serveur appelle « côte à
 * côte ».
 */
export function chairsOf(table: SeatingTableLayout): readonly Chair[] {
  return localChairsOf(table).map((chair) => ({ ...chair, ...placed(table, chair) }));
}

/** Les mêmes, dans le repère de la table : son centre est l'origine, sans rotation. */
export function localChairsOf(table: SeatingTableFurniture): readonly Chair[] {
  const points = table.shape === "round" ? roundChairs(table) : rectangleChairs(table);
  return points.map((point, index) => ({ number: index + 1, ...point }));
}

function roundChairs({ widthCm, seats }: SeatingTableFurniture): readonly FloorPoint[] {
  const radius = widthCm / 2 + CHAIR_OFFSET_CM;
  return Array.from({ length: seats }, (_, index) => {
    const angle = (index / seats) * 2 * Math.PI;
    return { xCm: radius * Math.sin(angle), yCm: -radius * Math.cos(angle) };
  });
}

/** Les chaises où l'on peut s'asseoir. */
export function openChairsOf(table: SeatingTableLayout): readonly Chair[] {
  return chairsOf(table).filter(({ number }) => !table.closedSeats.includes(number));
}

/** Chaque côté reçoit sa part des places, puis les répartit à intervalles égaux. */
function rectangleChairs(table: SeatingTableFurniture): readonly FloorPoint[] {
  const { widthCm, lengthCm } = table;
  const [top, right, bottom, left] = seatsBySide(table);
  const x = widthCm / 2 + CHAIR_OFFSET_CM;
  const y = lengthCm / 2 + CHAIR_OFFSET_CM;
  return [
    ...along(top, widthCm).map((at) => ({ xCm: at, yCm: -y })),
    ...along(right, lengthCm).map((at) => ({ xCm: x, yCm: at })),
    ...along(bottom, widthCm).map((at) => ({ xCm: -at, yCm: y })),
    ...along(left, lengthCm).map((at) => ({ xCm: -x, yCm: -at })),
  ];
}

/** Les positions le long d'un côté, comptées depuis son milieu. */
function along(count: number, sideCm: number): readonly number[] {
  return Array.from({ length: count }, (_, index) => ((index + 0.5) / count - 0.5) * sideCm);
}

/** Les places par côté : haut, droite, bas, gauche. */
export function seatsBySide(
  table: SeatingTableFurniture,
): readonly [number, number, number, number] {
  return table.arrangement === "facing" ? facingSides(table) : allSides(table);
}

/** Sur les deux grands côtés ; la personne en trop s'assoit du premier. */
function facingSides(table: SeatingTableFurniture): readonly [number, number, number, number] {
  const more = Math.ceil(table.seats / 2);
  const less = table.seats - more;
  return liesAcross(table) ? [more, 0, less, 0] : [0, more, 0, less];
}

/** Au plus fort reste, selon la longueur de chaque côté. */
function allSides({
  widthCm,
  lengthCm,
  seats,
}: SeatingTableFurniture): readonly [number, number, number, number] {
  const perimeter = 2 * (widthCm + lengthCm);
  const across = (seats * widthCm) / perimeter;
  const down = (seats * lengthCm) / perimeter;
  const counts = [across, down, across, down].map(Math.floor);
  const missing = seats - counts.reduce((sum, count) => sum + count, 0);
  // À reste égal, les côtés opposés se servent ensemble : deux personnes se font face.
  const acrossFirst = across % 1 >= down % 1;
  const order = acrossFirst ? [0, 2, 1, 3] : [1, 3, 0, 2];
  for (const side of order.slice(0, missing)) {
    counts[side] = (counts[side] ?? 0) + 1;
  }
  const [top = 0, right = 0, bottom = 0, left = 0] = counts;
  return [top, right, bottom, left];
}

/** Son grand côté est-il celui du haut, avant rotation ? */
export function liesAcross({ widthCm, lengthCm }: SeatingTableFurniture): boolean {
  return widthCm >= lengthCm;
}

/** Du repère de la table à celui de la salle, rotation comprise. */
export function placed(table: Footprint, { xCm, yCm }: FloorPoint): FloorPoint {
  const { cos, sin } = turnOf(table);
  return {
    xCm: table.xCm + xCm * cos - yCm * sin,
    yCm: table.yCm + xCm * sin + yCm * cos,
  };
}

/** De la salle au repère de la table, rotation défaite. */
export function localTo(table: Footprint, point: FloorPoint): FloorPoint {
  const { cos, sin } = turnOf(table);
  const x = point.xCm - table.xCm;
  const y = point.yCm - table.yCm;
  return { xCm: x * cos + y * sin, yCm: -x * sin + y * cos };
}

function turnOf({ rotationDeg }: Footprint): {
  readonly cos: number;
  readonly sin: number;
} {
  const angle = (rotationDeg * Math.PI) / 180;
  return { cos: Math.cos(angle), sin: Math.sin(angle) };
}

/** Le point est-il sur la table, élargie de `marginCm` ? */
export function covers(table: SeatingTableLayout, point: FloorPoint, marginCm = 0): boolean {
  const { xCm, yCm } = localTo(table, point);
  return table.shape === "round"
    ? Math.hypot(xCm, yCm) <= table.widthCm / 2 + marginCm
    : Math.abs(xCm) <= table.widthCm / 2 + marginCm &&
        Math.abs(yCm) <= table.lengthCm / 2 + marginCm;
}

/** Les deux tables se chevauchent-elles, chacune élargie de `marginCm` ? */
export function overlaps(a: Footprint, b: Footprint, marginCm = 0): boolean {
  const wideA = widened(a, marginCm);
  const wideB = widened(b, marginCm);
  if (wideA.shape === "round" && wideB.shape === "round") {
    const reach = (wideA.widthCm + wideB.widthCm) / 2;
    return Math.hypot(a.xCm - b.xCm, a.yCm - b.yCm) < reach - TOUCH_CM;
  }
  if (wideA.shape === "round") {
    return roundMeetsRectangle(wideA, wideB);
  }
  return wideB.shape === "round" ? roundMeetsRectangle(wideB, wideA) : rectanglesMeet(wideA, wideB);
}

function widened(table: Footprint, marginCm: number): Footprint {
  return {
    ...table,
    widthCm: table.widthCm + 2 * marginCm,
    lengthCm: table.lengthCm + 2 * marginCm,
  };
}

function roundMeetsRectangle(round: Footprint, rectangle: Footprint): boolean {
  const { xCm, yCm } = localTo(rectangle, round);
  const beyondX = Math.max(Math.abs(xCm) - rectangle.widthCm / 2, 0);
  const beyondY = Math.max(Math.abs(yCm) - rectangle.lengthCm / 2, 0);
  return Math.hypot(beyondX, beyondY) < round.widthCm / 2 - TOUCH_CM;
}

/** Axes séparateurs : deux rectangles sont disjoints dès qu'un de leurs axes les sépare. */
function rectanglesMeet(a: Footprint, b: Footprint): boolean {
  const axes = [a, b].flatMap((table) => {
    const { cos, sin } = turnOf(table);
    return [
      { xCm: cos, yCm: sin },
      { xCm: -sin, yCm: cos },
    ];
  });
  return axes.every((axis) => {
    const spanA = spanOn(axis, a);
    const spanB = spanOn(axis, b);
    return spanA.min < spanB.max - TOUCH_CM && spanB.min < spanA.max - TOUCH_CM;
  });
}

function spanOn(
  axis: FloorPoint,
  table: Footprint,
): { readonly min: number; readonly max: number } {
  const dots = cornersOf(table).map(({ xCm, yCm }) => xCm * axis.xCm + yCm * axis.yCm);
  return { min: Math.min(...dots), max: Math.max(...dots) };
}

function cornersOf(table: Footprint): readonly FloorPoint[] {
  const x = table.widthCm / 2;
  const y = table.lengthCm / 2;
  return [
    { xCm: -x, yCm: -y },
    { xCm: x, yCm: -y },
    { xCm: x, yCm: y },
    { xCm: -x, yCm: y },
  ].map((corner) => placed(table, corner));
}

/** La demi-emprise de la table, tournée, sur chaque axe de la salle. */
export function halfExtentOf(table: Footprint): FloorPoint {
  if (table.shape === "round") {
    return { xCm: table.widthCm / 2, yCm: table.widthCm / 2 };
  }
  const corners = cornersOf(table);
  return {
    xCm: Math.max(...corners.map(({ xCm }) => xCm)) - table.xCm,
    yCm: Math.max(...corners.map(({ yCm }) => yCm)) - table.yCm,
  };
}

/** Le centre le plus proche qui garde la table entre les murs, en centimètres entiers. */
export function insideRoom(
  table: Footprint,
  { xCm, yCm }: FloorPoint,
  room: FloorSize,
): FloorPoint {
  const half = halfExtentOf(table);
  return {
    xCm: between(xCm, half.xCm, room.widthCm),
    yCm: between(yCm, half.yCm, room.lengthCm),
  };
}

function between(value: number, half: number, size: number): number {
  const low = Math.ceil(half);
  const high = Math.floor(size - half);
  return low > high ? Math.round(size / 2) : Math.min(Math.max(Math.round(value), low), high);
}

export function sticksOut(table: Footprint, room: FloorSize): boolean {
  const half = halfExtentOf(table);
  return (
    table.xCm - half.xCm < -TOUCH_CM ||
    table.yCm - half.yCm < -TOUCH_CM ||
    table.xCm + half.xCm > room.widthCm + TOUCH_CM ||
    table.yCm + half.yCm > room.lengthCm + TOUCH_CM
  );
}

/** Du pointeur, en pixels, à la salle : le dessin garde ses proportions. */
export function pointInRoom(
  box: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  },
  view: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  },
  clientX: number,
  clientY: number,
): FloorPoint | null {
  if (box.width === 0 || box.height === 0) {
    return null;
  }
  return {
    xCm: view.x + ((clientX - box.left) / box.width) * view.width,
    yCm: view.y + ((clientY - box.top) / box.height) * view.height,
  };
}

/** Un contour sans creux touche-t-il cet objet ? Bord à bord, non. */
export function meetsPolygon(points: readonly FloorPoint[], other: Footprint): boolean {
  const edges = points.map((point, index) => [point, points[(index + 1) % points.length]] as const);
  if (other.shape === "round") {
    const reach = other.widthCm / 2 - TOUCH_CM;
    return (
      insidePolygon(points, other) ||
      edges.some(([from, to]) => to !== undefined && distanceTo(other, from, to) < reach)
    );
  }
  const corners = cornersOf(other);
  const sides = [
    ...edges,
    ...corners.map((corner, index) => [corner, corners[(index + 1) % corners.length]] as const),
  ];
  return sides.every(([from, to]) => {
    if (to === undefined) {
      return true;
    }
    const length = Math.hypot(to.xCm - from.xCm, to.yCm - from.yCm);
    const axis = { xCm: (from.yCm - to.yCm) / length, yCm: (to.xCm - from.xCm) / length };
    const [a, b] = [shadowOn(axis, points), shadowOn(axis, corners)];
    return a.min < b.max - TOUCH_CM && b.min < a.max - TOUCH_CM;
  });
}

function shadowOn(axis: FloorPoint, points: readonly FloorPoint[]) {
  const dots = points.map(({ xCm, yCm }) => xCm * axis.xCm + yCm * axis.yCm);
  return { min: Math.min(...dots), max: Math.max(...dots) };
}

/** Toujours du même côté des bords, dans un sens ou dans l'autre. */
function insidePolygon(points: readonly FloorPoint[], { xCm, yCm }: FloorPoint): boolean {
  const sides = points.map((from, index) => {
    const to = points[(index + 1) % points.length] ?? from;
    return (to.xCm - from.xCm) * (yCm - from.yCm) - (to.yCm - from.yCm) * (xCm - from.xCm);
  });
  return sides.every((side) => side >= 0) || sides.every((side) => side <= 0);
}

function distanceTo(point: FloorPoint, from: FloorPoint, to: FloorPoint): number {
  const [x, y] = [to.xCm - from.xCm, to.yCm - from.yCm];
  const along = ((point.xCm - from.xCm) * x + (point.yCm - from.yCm) * y) / (x * x + y * y);
  const at = Math.min(Math.max(along, 0), 1);
  return Math.hypot(point.xCm - from.xCm - x * at, point.yCm - from.yCm - y * at);
}

/** Un contour quelconque, creux compris, touche-t-il cet objet ? Bord à bord, non. */
export function meetsOutline(points: readonly FloorPoint[], other: Footprint): boolean {
  const edges = ringOf(points);
  if (other.shape === "round") {
    const reach = other.widthCm / 2 - TOUCH_CM;
    return (
      insideOutline(points, other) ||
      edges.some(([from, to]) => distanceTo(other, from, to) < reach)
    );
  }
  const corners = cornersOf({
    ...other,
    widthCm: other.widthCm - 2 * TOUCH_CM,
    lengthCm: other.lengthCm - 2 * TOUCH_CM,
  });
  return (
    corners.some((corner) => insideOutline(points, corner)) ||
    points.some((point) => insidePolygon(corners, point)) ||
    edges.some((edge) => ringOf(corners).some((side) => cross(edge, side)))
  );
}

type Edge = readonly [FloorPoint, FloorPoint];

function ringOf(points: readonly FloorPoint[]): readonly Edge[] {
  return points.map((point, index) => [point, points[(index + 1) % points.length] ?? point]);
}

/** Pair ou impair : combien de bords une demi-droite partie du point traverse. */
function insideOutline(points: readonly FloorPoint[], { xCm, yCm }: FloorPoint): boolean {
  const crossed = ringOf(points).filter(
    ([a, b]) =>
      a.yCm > yCm !== b.yCm > yCm &&
      xCm < ((b.xCm - a.xCm) * (yCm - a.yCm)) / (b.yCm - a.yCm) + a.xCm,
  );
  return crossed.length % 2 === 1;
}

function cross([a, b]: Edge, [c, d]: Edge): boolean {
  const side = (from: FloorPoint, to: FloorPoint, { xCm, yCm }: FloorPoint): number =>
    (to.xCm - from.xCm) * (yCm - from.yCm) - (to.yCm - from.yCm) * (xCm - from.xCm);
  return side(a, b, c) > 0 !== side(a, b, d) > 0 && side(c, d, a) > 0 !== side(c, d, b) > 0;
}
