import type {
  SeatingPlanSpaceView,
  SeatingRoomView,
  SeatingTableLayout,
  SeatingWall,
} from "@lfd/backoffice-contracts";

import { alignedAt, type Aligned, type Guide, type Measure, measuresAround } from "./alignment";
import {
  type FloorPoint,
  type FloorSize,
  type Footprint,
  halfExtentOf,
  insideRoom,
  overlaps,
} from "./geometry";
import { solidFootprints } from "./blocks";
import { straightFootprints, type WalledRoom } from "./partitions";
import { withChairs } from "./room-draft";

/** Un espace posé dans le plan, son décor dans SON repère. */
export type FloorSpace = SeatingPlanSpaceView;

/** Un pas de grille pour poser un espace. */
const SNAP_CM = 5;
/** Plus étroit, on ne passe pas d'un espace à l'autre. */
const MIN_PASSAGE_CM = 60;
/** Si près du mur, un meuble est contre lui. */
const AGAINST_CM = 10;
/** Le côté d'une icône d'espace, dans le carré de la bibliothèque. */
const ICON = 76;

export function spaceName({ name, number }: Pick<FloorSpace, "name" | "number">): string {
  return name === "" ? `Espace ${number}` : name;
}

/** « 12 × 8,5 m ». */
export function sizeLabel({ widthCm, lengthCm }: FloorSize): string {
  const metres = (cm: number) => (cm / 100).toLocaleString("fr-FR");
  return `${metres(widthCm)} × ${metres(lengthCm)} m`;
}

/** Sa silhouette, à ses proportions. */
export function spaceIcon({ widthCm, lengthCm }: FloorSize): string {
  const scale = ICON / Math.max(widthCm, lengthCm);
  const [x, y] = [(widthCm * scale) / 2, (lengthCm * scale) / 2];
  return `M${-x} ${40 - y}H${x}V${40 + y}H${-x}Z`;
}

/** Le même espace, vu comme une salle à dessiner. */
export function roomOf(space: FloorSpace): WalledRoom {
  const { widthCm, lengthCm, partitions, blocks } = space;
  return { widthCm, lengthCm, partitions, blocks };
}

export function shifted<T extends FloorPoint>(held: T, by: FloorPoint, sign: 1 | -1 = 1): T {
  return { ...held, xCm: held.xCm + sign * by.xCm, yCm: held.yCm + sign * by.yCm };
}

/** Le rectangle qui les entoure tous. */
export function frameOf(spaces: readonly (FloorPoint & FloorSize)[]): FloorPoint & FloorSize {
  const xCm = Math.min(...spaces.map((space) => space.xCm));
  const yCm = Math.min(...spaces.map((space) => space.yCm));
  return {
    xCm,
    yCm,
    widthCm: Math.max(...spaces.map((space) => space.xCm + space.widthCm)) - xCm,
    lengthCm: Math.max(...spaces.map((space) => space.yCm + space.lengthCm)) - yCm,
  };
}

/** L'espace qui porte ce point ; sur un mur commun, le premier posé, comme le serveur. */
export function spaceAt(spaces: readonly FloorSpace[], point: FloorPoint): FloorSpace | null {
  return spaces.find((space) => gapTo(space, point) === 0) ?? null;
}

/** Dans le vide entre deux espaces, le plus proche. */
export function nearestSpace(spaces: readonly FloorSpace[], point: FloorPoint): FloorSpace | null {
  const [nearest] = [...spaces].sort((a, b) => gapTo(a, point) - gapTo(b, point));
  return nearest ?? null;
}

function gapTo(space: FloorSpace, { xCm, yCm }: FloorPoint): number {
  return Math.hypot(
    Math.max(space.xCm - xCm, 0, xCm - space.xCm - space.widthCm),
    Math.max(space.yCm - yCm, 0, yCm - space.yCm - space.lengthCm),
  );
}

export function tablesIn<T extends FloorPoint>(
  space: FloorSpace,
  spaces: readonly FloorSpace[],
  tables: readonly T[],
): readonly T[] {
  return tables.filter((table) => spaceAt(spaces, table)?.number === space.number);
}

/** La table s'aligne et reste dans l'espace visé. */
export function alignedIn(
  space: FloorSpace,
  table: Footprint,
  to: FloorPoint,
  others: readonly Footprint[],
  reachCm: number,
): Aligned {
  const { point, guides } = alignedAt(
    table,
    shifted(to, space, -1),
    [...others.map((other) => shifted(other, space, -1)), ...fixedIn(space)],
    space,
    reachCm,
  );
  return { point: shifted(point, space), guides: guides.map((guide) => lineIn(space, guide)) };
}

export function measuresIn(
  space: FloorSpace,
  table: Footprint,
  others: readonly Footprint[],
): readonly Measure[] {
  return measuresAround(
    shifted(table, space, -1),
    [...others.map((other) => shifted(other, space, -1)), ...fixedIn(space)],
    space,
  ).map((measure) => ({ ...measure, ...lineIn(space, measure) }));
}

export function insideSpace(space: FloorSpace, table: Footprint, to: FloorPoint): FloorPoint {
  return shifted(insideRoom(table, shifted(to, space, -1), space), space);
}

/**
 * Au clavier : la table s'arrête au mur, sauf si l'espace voisin commence là ; elle y entre.
 */
export function steppedTo(
  spaces: readonly FloorSpace[],
  table: Footprint,
  from: FloorPoint,
  to: FloorPoint,
): FloorPoint {
  const half = halfExtentOf(table);
  const edge = {
    xCm: to.xCm + Math.sign(to.xCm - from.xCm) * half.xCm,
    yCm: to.yCm + Math.sign(to.yCm - from.yCm) * half.yCm,
  };
  const here = spaceAt(spaces, from) ?? nearestSpace(spaces, from);
  const stays = here !== null && gapTo(here, edge) === 0;
  const space = stays ? here : (spaceAt(spaces, edge) ?? here);
  return space === null ? to : insideSpace(space, table, to);
}

/** Les cloisons droites, les bars et les meubles d'un espace, dans son repère. */
function fixedIn({ partitions, blocks }: FloorSpace): readonly Footprint[] {
  return [...straightFootprints(partitions), ...solidFootprints(blocks)];
}

function lineIn(space: FloorSpace, { from, to }: Guide): Guide {
  return { from: shifted(from, space), to: shifted(to, space) };
}

/**
 * Une table faite pour un espace, donnée dans le repère du plan. Elle va dans le premier où
 * elle tient sans en gêner une autre ; sinon dans le premier de la liste.
 */
export function madeFor(
  spaces: readonly FloorSpace[],
  tables: readonly SeatingTableLayout[],
  make: (space: FloorSpace, tables: readonly SeatingTableLayout[]) => SeatingTableLayout | null,
): SeatingTableLayout | null {
  const made = spaces.flatMap((space) => {
    const table = make(
      space,
      tables.map((held) => shifted(held, space, -1)),
    );
    return table === null ? [] : [shifted(table, space)];
  });
  const clear = made.find((table) =>
    tables.every((held) => !overlaps(withChairs(table), withChairs(held))),
  );
  return clear ?? made[0] ?? null;
}

/**
 * Où un espace se pose, au plus près de l'endroit voulu : ses murs s'aimantent à ceux des
 * autres, et il n'en recouvre jamais un.
 *
 * @param reachCm la portée de l'aimant ; à zéro, il est coupé.
 */
export function landingOf(
  size: FloorSize,
  wanted: FloorPoint,
  others: readonly FloorSpace[],
  reachCm: number,
): FloorPoint {
  const columns = others.flatMap(({ xCm, widthCm }) => edgesOf(xCm, widthCm, size.widthCm));
  const rows = others.flatMap(({ yCm, lengthCm }) => edgesOf(yCm, lengthCm, size.lengthCm));
  const spot = {
    xCm: attracted(wanted.xCm, columns, reachCm),
    yCm: attracted(wanted.yCm, rows, reachCm),
  };
  const isClear = (at: FloorPoint) => others.every((other) => !cover({ ...size, ...at }, other));
  if (isClear(spot)) {
    return spot;
  }
  const frame = frameOf(others);
  const distance = ({ xCm, yCm }: FloorPoint) => Math.hypot(xCm - wanted.xCm, yCm - wanted.yCm);
  const [nearest] = [...others, frame]
    .flatMap((other) => [
      { ...spot, xCm: other.xCm + other.widthCm },
      { ...spot, xCm: other.xCm - size.widthCm },
      { ...spot, yCm: other.yCm + other.lengthCm },
      { ...spot, yCm: other.yCm - size.lengthCm },
    ])
    .filter(isClear)
    .sort((a, b) => distance(a) - distance(b));
  return nearest ?? spot;
}

/** Bord à bord d'un côté ou de l'autre, ou alignés sur un même mur. */
function edgesOf(at: number, length: number, own: number): readonly number[] {
  return [at + length, at - own, at, at + length - own];
}

function attracted(wanted: number, edges: readonly number[], reachCm: number): number {
  const [nearest] = edges
    .filter((edge) => Math.abs(edge - wanted) <= reachCm)
    .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
  return nearest ?? Math.round(wanted / SNAP_CM) * SNAP_CM;
}

function cover(a: FloorPoint & FloorSize, b: FloorPoint & FloorSize): boolean {
  return (
    a.xCm < b.xCm + b.widthCm &&
    b.xCm < a.xCm + a.widthCm &&
    a.yCm < b.yCm + b.lengthCm &&
    b.yCm < a.yCm + a.lengthCm
  );
}

/** Sans glisser : contre le mur de droite du plus à droite. */
export function besideAll(spaces: readonly FloorSpace[]): FloorPoint {
  const [last] = [...spaces].sort((a, b) => b.xCm + b.widthCm - a.xCm - a.widthCm);
  return last === undefined ? { xCm: 0, yCm: 0 } : { xCm: last.xCm + last.widthCm, yCm: last.yCm };
}

/**
 * Les **passages** : là où deux espaces se touchent, leur mur s'ouvre, sauf derrière un bar,
 * un meuble ou une zone non concernée. Si l'un des deux y a une porte, le mur reste et c'est
 * par elle qu'on passe.
 */
export function passagesOf(spaces: readonly FloorSpace[]): readonly Guide[] {
  return spaces.flatMap((a) =>
    spaces.flatMap((b) => {
      const beside = rightOf(a) === b.xCm ? openings(a, "right", b, "left") : [];
      const under = bottomOf(a) === b.yCm ? openings(a, "bottom", b, "top") : [];
      return [
        ...beside.map(({ low, high }) => ({
          from: { xCm: b.xCm, yCm: low },
          to: { xCm: b.xCm, yCm: high },
        })),
        ...under.map(({ low, high }) => ({
          from: { xCm: low, yCm: b.yCm },
          to: { xCm: high, yCm: b.yCm },
        })),
      ];
    }),
  );
}

interface Span {
  readonly low: number;
  readonly high: number;
}

const rightOf = ({ xCm, widthCm }: FloorSpace): number => xCm + widthCm;
const bottomOf = ({ yCm, lengthCm }: FloorSpace): number => yCm + lengthCm;

/** Le long du mur commun, ce qui est libre des deux côtés. */
function openings(
  a: FloorSpace,
  wallA: SeatingWall,
  b: FloorSpace,
  wallB: SeatingWall,
): readonly Span[] {
  const [alongA, alongB] = [alongOf(a, wallA), alongOf(b, wallB)];
  const shared = {
    low: Math.max(alongA.low, alongB.low),
    high: Math.min(alongA.high, alongB.high),
  };
  if ([...doorSpans(a, wallA), ...doorSpans(b, wallB)].some((door) => meet(door, shared))) {
    return [];
  }
  return [...solidSpans(a, wallA), ...solidSpans(b, wallB)]
    .reduce<readonly Span[]>(
      (free, solid) =>
        free.flatMap((span) =>
          meet(span, solid)
            ? [
                { low: span.low, high: solid.low },
                { low: solid.high, high: span.high },
              ]
            : [span],
        ),
      [shared],
    )
    .filter(({ low, high }) => high - low >= MIN_PASSAGE_CM);
}

function meet(a: Span, b: Span): boolean {
  return a.low < b.high && b.low < a.high;
}

function isUpright(wall: SeatingWall): boolean {
  return wall === "left" || wall === "right";
}

function alongOf(space: FloorSpace, wall: SeatingWall): Span {
  return isUpright(wall)
    ? { low: space.yCm, high: bottomOf(space) }
    : { low: space.xCm, high: rightOf(space) };
}

function doorSpans(space: FloorSpace, wall: SeatingWall): readonly Span[] {
  const { low } = alongOf(space, wall);
  return space.doors
    .filter((door) => door.wall === wall)
    .map(({ atCm, widthCm }) => ({
      low: low + atCm - widthCm / 2,
      high: low + atCm + widthCm / 2,
    }));
}

/** Ce qui est posé contre ce mur. */
function solidSpans(space: FloorSpace, wall: SeatingWall): readonly Span[] {
  const { low } = alongOf(space, wall);
  return space.blocks
    .filter(({ kind }) => kind !== "zone")
    .flatMap((block) => {
      const half = halfExtentOf({ ...block, shape: "rectangle" });
      const [at, reach, along, side] = isUpright(wall)
        ? [block.xCm, half.xCm, block.yCm, half.yCm]
        : [block.yCm, half.yCm, block.xCm, half.xCm];
      const size = isUpright(wall) ? space.widthCm : space.lengthCm;
      const gap = wall === "left" || wall === "top" ? at - reach : size - at - reach;
      return gap > AGAINST_CM ? [] : [{ low: low + along - side, high: low + along + side }];
    });
}

/** Un espace du lieu, tel qu'il se poserait ici ; le serveur lui donnera son vrai numéro. */
export function comingSpace(
  { id, name, widthCm, lengthCm, doors, partitions, blocks }: SeatingRoomView,
  setupId: string | null,
  at: FloorPoint,
): FloorSpace {
  const decor = { doors, partitions, blocks };
  return { number: 0, name, roomId: id, setupId, ...at, widthCm, lengthCm, ...decor };
}
