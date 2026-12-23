import {
  type FloorPoint,
  type FloorSize,
  type FloorTable,
  type Footprint,
  halfExtentOf,
  insideRoom,
} from "./geometry";

/** Un trait d'alignement, en travers du plan. */
export interface Guide {
  readonly from: FloorPoint;
  readonly to: FloorPoint;
}

/** Une distance mesurée, de bord à bord. */
export interface Measure extends Guide {
  readonly cm: number;
}

export interface Aligned {
  readonly point: FloorPoint;
  readonly guides: readonly Guide[];
}

/** Sur un axe : de quoi à quoi va un objet. */
interface Span {
  readonly low: number;
  readonly high: number;
}

/** Une ligne à suivre, et l'objet qui la donne, vu en travers. */
interface Line {
  readonly at: number;
  readonly across: Span;
}

/** Une position s'arrondit au centimètre : la ligne visée reste la même. */
const SAME_CM = 0.75;
/** Sous cette distance, la cote ne se lirait pas. */
const MIN_MEASURE_CM = 1;

/**
 * L'endroit voulu, attiré par ce qui l'entoure : bords et milieux des autres tables,
 * milieu de l'espace. Chaque axe s'aligne pour lui-même.
 *
 * @param reachCm la portée de l'aimant ; à zéro, il est coupé.
 */
export function alignedAt(
  table: FloorTable,
  wanted: FloorPoint,
  others: readonly FloorTable[],
  room: FloorSize,
  reachCm: number,
): Aligned {
  const free = insideRoom(table, wanted, room);
  if (reachCm <= 0) {
    return { point: free, guides: [] };
  }
  const half = halfExtentOf(table);
  const boxes = others.map(boxOf);
  const columns = [
    ...boxes.flatMap(({ x, y }) => linesOf(x, y)),
    { at: room.widthCm / 2, across: { low: 0, high: room.lengthCm } },
  ];
  const rows = [
    ...boxes.flatMap(({ x, y }) => linesOf(y, x)),
    { at: room.lengthCm / 2, across: { low: 0, high: room.widthCm } },
  ];
  const point = insideRoom(
    table,
    {
      xCm: attracted(free.xCm, half.xCm, columns, reachCm),
      yCm: attracted(free.yCm, half.yCm, rows, reachCm),
    },
    room,
  );
  const box = boxOf({ ...table, ...point });
  return {
    point,
    guides: [
      ...followed(point.xCm, half.xCm, columns, box.y).map(({ at, across }) => ({
        from: { xCm: at, yCm: across.low },
        to: { xCm: at, yCm: across.high },
      })),
      ...followed(point.yCm, half.yCm, rows, box.x).map(({ at, across }) => ({
        from: { xCm: across.low, yCm: at },
        to: { xCm: across.high, yCm: at },
      })),
    ],
  };
}

/** Son début, son milieu et sa fin. */
function linesOf(along: Span, across: Span): readonly Line[] {
  return [along.low, (along.low + along.high) / 2, along.high].map((at) => ({ at, across }));
}

/** Le centre qui pose un bord, ou le milieu, sur la ligne la plus proche. */
function attracted(center: number, half: number, lines: readonly Line[], reachCm: number): number {
  const [nearest] = lines
    .flatMap(({ at }) => [at - half, at, at + half])
    .filter((target) => Math.abs(target - center) <= reachCm)
    .sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
  return nearest === undefined ? center : Math.round(nearest);
}

/** Les lignes que l'objet suit vraiment, chacune tirée jusqu'à lui. */
function followed(
  center: number,
  half: number,
  lines: readonly Line[],
  own: Span,
): readonly Line[] {
  const merged = new Map<number, Line>();
  for (const { at, across } of lines) {
    if ([center - half, center, center + half].some((edge) => Math.abs(edge - at) <= SAME_CM)) {
      const key = Math.round(at);
      const held = merged.get(key)?.across ?? own;
      merged.set(key, {
        at,
        across: { low: Math.min(held.low, across.low), high: Math.max(held.high, across.high) },
      });
    }
  }
  return [...merged.values()];
}

/** Du bord de la table à ce qu'elle rencontre de chaque côté : une autre table, ou le mur. */
export function measuresAround(
  table: Footprint,
  others: readonly Footprint[],
  room: FloorSize,
): readonly Measure[] {
  const box = boxOf(table);
  const boxes = others.map(boxOf);
  const beside = boxes.filter(({ y }) => crosses(y, box.y)).map(({ x }) => x);
  const facing = boxes.filter(({ x }) => crosses(x, box.x)).map(({ y }) => y);
  const across = (yCm: number, from: number, to: number) =>
    measure({ xCm: from, yCm }, { xCm: to, yCm });
  const down = (xCm: number, from: number, to: number) =>
    measure({ xCm, yCm: from }, { xCm, yCm: to });
  const { xCm, yCm } = table;
  return [
    across(yCm, before(box.x, beside), box.x.low),
    across(yCm, box.x.high, after(box.x, beside, room.widthCm)),
    down(xCm, before(box.y, facing), box.y.low),
    down(xCm, box.y.high, after(box.y, facing, room.lengthCm)),
  ].filter(({ cm }) => cm >= MIN_MEASURE_CM);
}

/** La fin du dernier obstacle avant l'objet ; sinon le mur. */
function before(own: Span, obstacles: readonly Span[]): number {
  return Math.max(0, ...obstacles.filter(({ high }) => high <= own.low).map(({ high }) => high));
}

function after(own: Span, obstacles: readonly Span[], wall: number): number {
  return Math.min(wall, ...obstacles.filter(({ low }) => low >= own.high).map(({ low }) => low));
}

export function measure(from: FloorPoint, to: FloorPoint): Measure {
  return { from, to, cm: Math.round(to.xCm - from.xCm + (to.yCm - from.yCm)) };
}

function crosses(a: Span, b: Span): boolean {
  return a.low < b.high && b.low < a.high;
}

function boxOf(table: Footprint): { readonly x: Span; readonly y: Span } {
  const half = halfExtentOf(table);
  return {
    x: { low: table.xCm - half.xCm, high: table.xCm + half.xCm },
    y: { low: table.yCm - half.yCm, high: table.yCm + half.yCm },
  };
}

const METRES = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** « 1,25 m », comme sur un plan. */
export function measureLabel(cm: number): string {
  return `${METRES.format(cm / 100)} m`;
}
