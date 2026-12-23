import type {
  SeatingDoor,
  SeatingPartition,
  SeatingTableLayout,
  SeatingWall,
} from "@lfd/backoffice-contracts";

import type { Measure } from "./alignment";
import { meetsBlock } from "./block-outline";
import { blockName } from "./blocks";
import { type FloorPoint, type Footprint, overlaps } from "./geometry";
import {
  PARTITION_CM,
  partitionFootprint,
  partitionLength,
  startOf,
  endOf,
  type WalledRoom,
} from "./partitions";
import { type LayoutWarning, withChairs } from "./room-draft";

/** Une porte ordinaire. */
export const NEW_DOOR = { name: "", widthCm: 90, flipped: false, emergency: false } as const;
/** Une sortie de secours, plus large d'usage. */
export const NEW_EXIT = { ...NEW_DOOR, widthCm: 140, emergency: true } as const;
/** Ce qui doit rester libre devant une sortie de secours, battant compris. */
const EXIT_CLEARANCE_CM = 150;
/** Au-delà, elle s'ouvre à deux battants. */
const DOUBLE_FROM_CM = 160;
/** Une porte s'aligne sur ce pas. */
const SNAP_CM = 5;

/** Un mur de l'espace, ou le numéro d'une cloison. */
export type DoorWall = SeatingDoor["wall"];

const OUTER_WALLS = ["top", "right", "bottom", "left"] as const;

export const WALL_OPTIONS: readonly { readonly value: SeatingWall; readonly label: string }[] = [
  { value: "top", label: "Mur du haut" },
  { value: "right", label: "Mur de droite" },
  { value: "bottom", label: "Mur du bas" },
  { value: "left", label: "Mur de gauche" },
];

/** Où une porte est posée. */
export type DoorSpot = Pick<SeatingDoor, "wall" | "atCm" | "flipped">;

/** Une porte dans le repère de la salle : son mur suit +x, l'intérieur est vers +y. */
export interface DoorPose extends FloorPoint {
  readonly rotationDeg: number;
}

export function doorName({ name, emergency }: SeatingDoor, index: number): string {
  return name.trim() === "" ? `${emergency ? "Sortie de secours" : "Porte"} ${index + 1}` : name;
}

/** Un mur, quel qu'il soit : d'où il part, où il va, et de quel côté on s'ouvre. */
interface WallLine {
  readonly origin: FloorPoint;
  /** Un centimètre le long du mur. */
  readonly step: FloorPoint;
  readonly lengthCm: number;
  readonly rotationDeg: number;
}

/** `null` : la cloison n'existe plus. */
function lineOf(wall: DoorWall, room: WalledRoom): WallLine | null {
  switch (wall) {
    case "top":
      return across({ xCm: 0, yCm: 0 }, room.widthCm, 0);
    case "bottom":
      return across({ xCm: 0, yCm: room.lengthCm }, room.widthCm, 180);
    case "left":
      return down({ xCm: 0, yCm: 0 }, room.lengthCm, 270);
    case "right":
      return down({ xCm: room.widthCm, yCm: 0 }, room.lengthCm, 90);
    default: {
      const partition = (room.partitions ?? []).find(({ number }) => number === wall);
      return partition === undefined ? null : partitionLine(partition);
    }
  }
}

function across(origin: FloorPoint, lengthCm: number, rotationDeg: number): WallLine {
  return { origin, step: { xCm: 1, yCm: 0 }, lengthCm, rotationDeg };
}

function down(origin: FloorPoint, lengthCm: number, rotationDeg: number): WallLine {
  return { origin, step: { xCm: 0, yCm: 1 }, lengthCm, rotationDeg };
}

function partitionLine(partition: SeatingPartition): WallLine {
  const [start, end] = [startOf(partition), endOf(partition)];
  const { widthCm, rotationDeg } = partitionFootprint(partition);
  return {
    origin: start,
    step: { xCm: (end.xCm - start.xCm) / widthCm, yCm: (end.yCm - start.yCm) / widthCm },
    lengthCm: partitionLength(partition),
    rotationDeg,
  };
}

function pointOn({ origin, step }: WallLine, atCm: number): FloorPoint {
  return { xCm: origin.xCm + step.xCm * atCm, yCm: origin.yCm + step.yCm * atCm };
}

export function wallLength(wall: DoorWall, room: WalledRoom): number {
  return lineOf(wall, room)?.lengthCm ?? 0;
}

/** `null` : sa cloison n'existe plus. */
export function doorPose({ wall, atCm, flipped }: DoorSpot, room: WalledRoom): DoorPose | null {
  const line = lineOf(wall, room);
  return line === null
    ? null
    : { ...pointOn(line, atCm), rotationDeg: line.rotationDeg + (flipped ? 180 : 0) };
}

/** Le milieu le plus proche qui garde la porte dans son mur. */
export function onWall(
  wall: DoorWall,
  atCm: number,
  widthCm: number,
  room: WalledRoom,
  flipped = false,
): DoorSpot {
  const length = wallLength(wall, room);
  const low = Math.ceil(widthCm / 2);
  const high = Math.floor(length - widthCm / 2);
  const at = low > high ? length / 2 : Math.min(Math.max(atCm, low), high);
  return { wall, atCm: Math.round(at), flipped: typeof wall === "number" && flipped };
}

/**
 * La porte se colle au mur, ou à la cloison, le plus proche du pointeur. Sur une cloison,
 * elle s'ouvre du côté où l'on est.
 *
 * @param reachCm à cette distance du milieu du mur, elle s'y centre ; zéro : jamais.
 */
export function nearestWall(
  point: FloorPoint,
  widthCm: number,
  room: WalledRoom,
  reachCm = 0,
): DoorSpot {
  const longEnough = (room.partitions ?? []).filter((held) => partitionLength(held) >= widthCm);
  const walls: readonly DoorWall[] = [...OUTER_WALLS, ...longEnough.map(({ number }) => number)];
  const [nearest] = walls
    .flatMap((wall) => {
      const line = lineOf(wall, room);
      return line === null ? [] : [{ wall, line, ...projected(point, line) }];
    })
    .sort((a, b) => a.distance - b.distance);
  if (nearest === undefined) {
    return onWall("bottom", room.widthCm / 2, widthCm, room);
  }
  const { wall, line, at, side } = nearest;
  const middle = line.lengthCm / 2;
  const centred = reachCm > 0 && Math.abs(at - middle) <= reachCm;
  const wanted = centred ? middle : Math.round(at / SNAP_CM) * SNAP_CM;
  return onWall(wall, wanted, widthCm, room, side < 0);
}

/** Le point ramené sur le mur : à combien du début, à quelle distance, et de quel côté. */
function projected(point: FloorPoint, line: WallLine) {
  const x = point.xCm - line.origin.xCm;
  const y = point.yCm - line.origin.yCm;
  const at = Math.min(Math.max(x * line.step.xCm + y * line.step.yCm, 0), line.lengthCm);
  const foot = pointOn(line, at);
  return {
    at,
    distance: Math.hypot(point.xCm - foot.xCm, point.yCm - foot.yCm),
    side: y * line.step.xCm - x * line.step.yCm,
  };
}

/** De chaque bout de son mur au bord de la porte. */
export function doorMeasures(door: SeatingDoor, room: WalledRoom): readonly Measure[] {
  const line = lineOf(door.wall, room);
  if (line === null) {
    return [];
  }
  const half = door.widthCm / 2;
  const span = (from: number, to: number): Measure => ({
    from: pointOn(line, from),
    to: pointOn(line, to),
    cm: Math.round(to - from),
  });
  return [span(0, door.atCm - half), span(door.atCm + half, line.lengthCm)].filter(
    ({ cm }) => cm >= 1,
  );
}

/** Une cloison raccourcie garde ses portes ; retirée, elle les emporte. */
export function fittedDoors(
  doors: readonly SeatingDoor[],
  room: WalledRoom,
): readonly SeatingDoor[] {
  return doors.flatMap((door) => {
    if (typeof door.wall !== "number") {
      return [door];
    }
    return lineOf(door.wall, room) === null
      ? []
      : [{ ...door, ...onWall(door.wall, door.atCm, door.widthCm, room, door.flipped) }];
  });
}

/** Sans glisser : au milieu du premier mur libre, en commençant par celui du bas. */
export function freeDoor(
  room: WalledRoom,
  doors: readonly SeatingDoor[],
  model: Omit<SeatingDoor, "wall" | "atCm"> = NEW_DOOR,
): SeatingDoor {
  const spots = (["bottom", "top", "left", "right"] as const).map((wall) => ({
    ...model,
    ...onWall(wall, wallLength(wall, room) / 2, model.widthCm, room),
  }));
  const [first] = spots;
  return (
    spots.find((spot) => doors.every((door) => !doorsMeet(spot, door))) ??
    first ?? { ...model, wall: "bottom", atCm: room.widthCm / 2 }
  );
}

/** Le dessin d'une porte, dans son repère : ses battants et l'arc qu'ils balaient. */
export function doorPath(widthCm: number): string {
  const half = widthCm / 2;
  if (widthCm < DOUBLE_FROM_CM) {
    return `M${-half} 0V${widthCm}A${widthCm} ${widthCm} 0 0 0 ${half} 0`;
  }
  return `M${-half} 0V${half}A${half} ${half} 0 0 0 0 0M${half} 0V${half}A${half} ${half} 0 0 1 0 0`;
}

/** Jusqu'où un battant s'ouvre dans la salle. */
export function doorReach(widthCm: number): number {
  return widthCm < DOUBLE_FROM_CM ? widthCm : widthCm / 2;
}

/** Les champs du contrat, dans un ordre fixe. */
export function doorOf({
  name,
  wall,
  atCm,
  widthCm,
  flipped,
  emergency,
}: SeatingDoor): SeatingDoor {
  return { name, wall, atCm, widthCm, flipped, emergency };
}

/** Ce qui gêne une porte : on prévient, on ne refuse pas. Une sortie de secours, en rouge. */
export function doorWarnings(
  doors: readonly SeatingDoor[],
  tables: readonly SeatingTableLayout[],
  room: WalledRoom,
): readonly LayoutWarning[] {
  return doors.flatMap((door, index) => {
    const name = doorName(door, index);
    const blocked = blockersOf(door, tables, room);
    const other = doors.findIndex((one, rank) => rank > index && doorsMeet(door, one));
    const met = doors[other];
    const said = [
      sticksOutOfWall(door, room)
        ? `${name} dépasse de son mur : déplacez-la ou réduisez-la.`
        : null,
      met === undefined ? null : `${name} et ${doorName(met, other)} se chevauchent.`,
    ].filter((message) => message !== null);
    return [
      ...said.map((message) => ({ numbers: NONE, message, severe: false })),
      ...(blocked.names.length === 0
        ? []
        : [
            {
              numbers: blocked.numbers,
              message: door.emergency
                ? `${name} doit rester libre. Devant elle : ${blocked.names.join(", ")}.`
                : `${name} est gênée par ${blocked.names.join(", ")}.`,
              severe: door.emergency,
            },
          ]),
    ];
  });
}

const NONE: ReadonlySet<number> = new Set();

/** Ce qui est posé dans son passage ; une zone à garder libre n'en est pas. */
function blockersOf(
  door: SeatingDoor,
  tables: readonly SeatingTableLayout[],
  room: WalledRoom,
): { readonly numbers: ReadonlySet<number>; readonly names: readonly string[] } {
  const clearance = clearanceOf(door, room);
  if (clearance === null) {
    return { numbers: NONE, names: [] };
  }
  const numbers = tables
    .filter((table) => overlaps(clearance, withChairs(table)))
    .map(({ number }) => number);
  // Une cloison au ras de la porte borde le passage, elle ne le bouche pas.
  const between = { ...clearance, widthCm: Math.max(clearance.widthCm - 2 * PARTITION_CM, 1) };
  const partitions = (room.partitions ?? []).filter(
    (held) => held.number !== door.wall && overlaps(between, partitionFootprint(held)),
  );
  const blocks = (room.blocks ?? []).filter(
    (block) => block.kind !== "zone" && meetsBlock(block, clearance),
  );
  return {
    numbers: new Set(numbers),
    names: [
      ...(numbers.length === 0
        ? []
        : [`${numbers.length > 1 ? "les tables" : "la table"} ${numbers.join(", ")}`]),
      ...partitions.map(({ number }) => `la cloison ${number}`),
      ...blocks.map((block) => `« ${blockName(block)} »`),
    ],
  };
}

export function sticksOutOfWall({ wall, atCm, widthCm }: SeatingDoor, room: WalledRoom): boolean {
  return atCm < widthCm / 2 || atCm + widthCm / 2 > wallLength(wall, room);
}

function doorsMeet(a: SeatingDoor, b: SeatingDoor): boolean {
  return a.wall === b.wall && Math.abs(a.atCm - b.atCm) < (a.widthCm + b.widthCm) / 2;
}

/** Le sol que balaient ses battants : une table n'y a pas sa place. */
function clearanceOf(door: SeatingDoor, room: WalledRoom): Footprint | null {
  const pose = doorPose(door, room);
  if (pose === null) {
    return null;
  }
  const { xCm, yCm, rotationDeg } = pose;
  const swing = doorReach(door.widthCm);
  const reach = door.emergency ? Math.max(swing, EXIT_CLEARANCE_CM) : swing;
  const angle = (rotationDeg * Math.PI) / 180;
  return {
    shape: "rectangle",
    xCm: xCm - (Math.sin(angle) * reach) / 2,
    yCm: yCm + (Math.cos(angle) * reach) / 2,
    widthCm: door.widthCm,
    lengthCm: reach,
    rotationDeg,
  };
}
