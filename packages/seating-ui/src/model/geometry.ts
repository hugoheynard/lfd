import type { SeatingTableLayout } from "@lfd/backoffice-contracts";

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

/** Une chaise et son numéro de place. */
export interface Chair extends FloorPoint {
  readonly number: number;
}

/** Ce qu'un dépôt vise : une chaise, ou la table (`seatNumber` nul). */
export interface DropTarget {
  readonly tableKey: string;
  readonly seatNumber: number | null;
}

/** Le diamètre dessiné d'une chaise. */
export const CHAIR_CM = 44;
/** Du bord de la table au centre de la chaise. */
const CHAIR_OFFSET_CM = 26;
/** Ce que la table occupe avec ses chaises, au-delà de son bord. */
export const CHAIR_REACH_CM = CHAIR_OFFSET_CM + CHAIR_CM / 2;
/** Un doigt vise large : une chaise se prend un peu au-delà de son dessin. */
const CHAIR_GRAB_CM = CHAIR_CM * 0.65;
/** Deux tables qui se touchent bord à bord ne se chevauchent pas. */
const TOUCH_CM = 0.5;

/**
 * Les chaises d'une table, dans le sens des aiguilles d'une montre depuis le
 * haut : la dernière touche donc la première, ce que le serveur appelle « côte à
 * côte ».
 */
export function chairsOf(table: SeatingTableLayout): readonly Chair[] {
  const local = table.shape === "round" ? roundChairs(table) : rectangleChairs(table);
  return local.map((point, index) => ({ number: index + 1, ...placed(table, point) }));
}

function roundChairs({ widthCm, seats }: SeatingTableLayout): readonly FloorPoint[] {
  const radius = widthCm / 2 + CHAIR_OFFSET_CM;
  return Array.from({ length: seats }, (_, index) => {
    const angle = (index / seats) * 2 * Math.PI;
    return { xCm: radius * Math.sin(angle), yCm: -radius * Math.cos(angle) };
  });
}

/** Chaque côté reçoit sa part des places, puis les répartit à intervalles égaux. */
function rectangleChairs(table: SeatingTableLayout): readonly FloorPoint[] {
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

/** Les places par côté : haut, droite, bas, gauche, au plus fort reste. */
function seatsBySide({
  widthCm,
  lengthCm,
  seats,
}: SeatingTableLayout): readonly [number, number, number, number] {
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

/** Du repère de la table à celui de la salle, rotation comprise. */
function placed(table: SeatingTableLayout, { xCm, yCm }: FloorPoint): FloorPoint {
  const { cos, sin } = turnOf(table);
  return {
    xCm: table.xCm + xCm * cos - yCm * sin,
    yCm: table.yCm + xCm * sin + yCm * cos,
  };
}

function localTo(table: SeatingTableLayout, point: FloorPoint): FloorPoint {
  const { cos, sin } = turnOf(table);
  const x = point.xCm - table.xCm;
  const y = point.yCm - table.yCm;
  return { xCm: x * cos + y * sin, yCm: -x * sin + y * cos };
}

function turnOf({ rotationDeg }: SeatingTableLayout): {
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

/** Ce qu'un dépôt à cet endroit vise ; une chaise l'emporte sur sa table. */
export function dropTargetAt(tables: readonly FloorTable[], point: FloorPoint): DropTarget | null {
  const chairs = tables.flatMap((table) =>
    chairsOf(table).map((chair) => ({
      tableKey: table.key,
      seatNumber: chair.number,
      distance: Math.hypot(chair.xCm - point.xCm, chair.yCm - point.yCm),
    })),
  );
  const [nearest] = chairs
    .filter(({ distance }) => distance <= CHAIR_GRAB_CM)
    .sort((a, b) => a.distance - b.distance);
  if (nearest !== undefined) {
    return { tableKey: nearest.tableKey, seatNumber: nearest.seatNumber };
  }
  const table =
    tables.find((held) => covers(held, point)) ??
    tables.find((held) => covers(held, point, CHAIR_REACH_CM));
  return table === undefined ? null : { tableKey: table.key, seatNumber: null };
}

/** Les deux tables se chevauchent-elles, chacune élargie de `marginCm` ? */
export function overlaps(a: SeatingTableLayout, b: SeatingTableLayout, marginCm = 0): boolean {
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

function widened(table: SeatingTableLayout, marginCm: number): SeatingTableLayout {
  return {
    ...table,
    widthCm: table.widthCm + 2 * marginCm,
    lengthCm: table.lengthCm + 2 * marginCm,
  };
}

function roundMeetsRectangle(round: SeatingTableLayout, rectangle: SeatingTableLayout): boolean {
  const { xCm, yCm } = localTo(rectangle, round);
  const beyondX = Math.max(Math.abs(xCm) - rectangle.widthCm / 2, 0);
  const beyondY = Math.max(Math.abs(yCm) - rectangle.lengthCm / 2, 0);
  return Math.hypot(beyondX, beyondY) < round.widthCm / 2 - TOUCH_CM;
}

/** Axes séparateurs : deux rectangles sont disjoints dès qu'un de leurs axes les sépare. */
function rectanglesMeet(a: SeatingTableLayout, b: SeatingTableLayout): boolean {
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
  table: SeatingTableLayout,
): { readonly min: number; readonly max: number } {
  const dots = cornersOf(table).map(({ xCm, yCm }) => xCm * axis.xCm + yCm * axis.yCm);
  return { min: Math.min(...dots), max: Math.max(...dots) };
}

function cornersOf(table: SeatingTableLayout): readonly FloorPoint[] {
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
function halfExtentOf(table: SeatingTableLayout): FloorPoint {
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
  table: SeatingTableLayout,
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

export function sticksOut(table: SeatingTableLayout, room: FloorSize): boolean {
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
