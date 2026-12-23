import type { SeatingDoor, SeatingTableLayout, SeatingWall } from "@lfd/backoffice-contracts";

import { type Measure, measure } from "./alignment";
import { type FloorPoint, type FloorSize, type Footprint, overlaps } from "./geometry";
import { type LayoutWarning, withChairs } from "./room-draft";

/** Une porte ordinaire. */
export const NEW_DOOR = { name: "", widthCm: 90 } as const;
/** Au-delà, elle s'ouvre à deux battants. */
const DOUBLE_FROM_CM = 160;
/** Une porte s'aligne sur ce pas. */
const SNAP_CM = 5;

export const WALL_OPTIONS: readonly { readonly value: SeatingWall; readonly label: string }[] = [
  { value: "top", label: "Mur du haut" },
  { value: "right", label: "Mur de droite" },
  { value: "bottom", label: "Mur du bas" },
  { value: "left", label: "Mur de gauche" },
];

/** Où une porte est posée. */
export type DoorSpot = Pick<SeatingDoor, "wall" | "atCm">;

/** Une porte dans le repère de la salle : son mur suit +x, l'intérieur est vers +y. */
export interface DoorPose extends FloorPoint {
  readonly rotationDeg: number;
}

export function doorName({ name }: SeatingDoor, index: number): string {
  return name.trim() === "" ? `Porte ${index + 1}` : name;
}

export function wallLength(wall: SeatingWall, room: FloorSize): number {
  return wall === "top" || wall === "bottom" ? room.widthCm : room.lengthCm;
}

export function doorPose({ wall, atCm }: DoorSpot, room: FloorSize): DoorPose {
  switch (wall) {
    case "top":
      return { xCm: atCm, yCm: 0, rotationDeg: 0 };
    case "right":
      return { xCm: room.widthCm, yCm: atCm, rotationDeg: 90 };
    case "bottom":
      return { xCm: atCm, yCm: room.lengthCm, rotationDeg: 180 };
    case "left":
      return { xCm: 0, yCm: atCm, rotationDeg: 270 };
  }
}

/** Le milieu le plus proche qui garde la porte dans son mur. */
export function onWall(
  wall: SeatingWall,
  atCm: number,
  widthCm: number,
  room: FloorSize,
): DoorSpot {
  const low = Math.ceil(widthCm / 2);
  const high = Math.floor(wallLength(wall, room) - widthCm / 2);
  const at = low > high ? wallLength(wall, room) / 2 : Math.min(Math.max(atCm, low), high);
  return { wall, atCm: Math.round(at) };
}

/**
 * La porte se colle au mur le plus proche du pointeur.
 *
 * @param reachCm à cette distance du milieu du mur, elle s'y centre ; zéro : jamais.
 */
export function nearestWall(
  point: FloorPoint,
  widthCm: number,
  room: FloorSize,
  reachCm = 0,
): DoorSpot {
  const x = Math.min(Math.max(point.xCm, 0), room.widthCm);
  const y = Math.min(Math.max(point.yCm, 0), room.lengthCm);
  const distances: readonly (readonly [SeatingWall, number, number])[] = [
    ["top", y, x],
    ["right", room.widthCm - x, y],
    ["bottom", room.lengthCm - y, x],
    ["left", x, y],
  ];
  const [wall, , at] = distances.reduce((best, one) => (one[1] < best[1] ? one : best));
  const middle = wallLength(wall, room) / 2;
  const centred = reachCm > 0 && Math.abs(at - middle) <= reachCm;
  return onWall(wall, centred ? middle : Math.round(at / SNAP_CM) * SNAP_CM, widthCm, room);
}

/** De chaque coin de son mur au bord de la porte. */
export function doorMeasures(door: SeatingDoor, room: FloorSize): readonly Measure[] {
  const { wall, atCm, widthCm } = door;
  const length = wallLength(wall, room);
  const across = wall === "top" || wall === "bottom";
  const fixed = wall === "right" ? room.widthCm : wall === "bottom" ? room.lengthCm : 0;
  const on = (at: number): FloorPoint =>
    across ? { xCm: at, yCm: fixed } : { xCm: fixed, yCm: at };
  return [
    measure(on(0), on(atCm - widthCm / 2)),
    measure(on(atCm + widthCm / 2), on(length)),
  ].filter(({ cm }) => cm >= 1);
}

/** Sans glisser : au milieu du premier mur libre, en commençant par celui du bas. */
export function freeDoor(room: FloorSize, doors: readonly SeatingDoor[]): SeatingDoor {
  const spots = (["bottom", "top", "left", "right"] as const).map((wall) => ({
    ...NEW_DOOR,
    ...onWall(wall, wallLength(wall, room) / 2, NEW_DOOR.widthCm, room),
  }));
  const [first] = spots;
  return (
    spots.find((spot) => doors.every((door) => !doorsMeet(spot, door))) ??
    first ?? { ...NEW_DOOR, wall: "bottom", atCm: room.widthCm / 2 }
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
export function doorOf({ name, wall, atCm, widthCm }: SeatingDoor): SeatingDoor {
  return { name, wall, atCm, widthCm };
}

/** Ce qui gêne une porte : on prévient, on ne refuse pas. */
export function doorWarnings(
  doors: readonly SeatingDoor[],
  tables: readonly SeatingTableLayout[],
  room: FloorSize,
): readonly LayoutWarning[] {
  const none: ReadonlySet<number> = new Set();
  return doors.flatMap((door, index) => {
    const name = doorName(door, index);
    const blocking = tables
      .filter((table) => overlaps(clearanceOf(door, room), withChairs(table)))
      .map(({ number }) => number);
    const over = doors.slice(index + 1).findIndex((other) => doorsMeet(door, other));
    const other = doors[index + 1 + over];
    return [
      ...(sticksOutOfWall(door, room)
        ? [{ numbers: none, message: `${name} dépasse de son mur : déplacez-la ou réduisez-la.` }]
        : []),
      ...(over === -1 || other === undefined
        ? []
        : [
            {
              numbers: none,
              message: `${name} et ${doorName(other, index + 1 + over)} se chevauchent.`,
            },
          ]),
      ...(blocking.length === 0
        ? []
        : [
            {
              numbers: new Set(blocking),
              message: `${name} est gênée par ${blocking.length > 1 ? "les tables" : "la table"} ${blocking.join(", ")}.`,
            },
          ]),
    ];
  });
}

export function sticksOutOfWall({ wall, atCm, widthCm }: SeatingDoor, room: FloorSize): boolean {
  return atCm < widthCm / 2 || atCm + widthCm / 2 > wallLength(wall, room);
}

function doorsMeet(a: SeatingDoor, b: SeatingDoor): boolean {
  return a.wall === b.wall && Math.abs(a.atCm - b.atCm) < (a.widthCm + b.widthCm) / 2;
}

/** Le sol que balaient ses battants : une table n'y a pas sa place. */
function clearanceOf(door: SeatingDoor, room: FloorSize): Footprint {
  const { xCm, yCm, rotationDeg } = doorPose(door, room);
  const reach = doorReach(door.widthCm);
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
