import type { SeatingBlock, SeatingPartition, SeatingTableLayout } from "@lfd/backoffice-contracts";

import type { FloorPoint, FloorSize, Footprint } from "./geometry";
import { overlaps } from "./geometry";
import { type LayoutWarning, withChairs } from "./room-draft";

/** L'épaisseur d'une cloison : elle se lit comme un mur, d'un coup d'œil. */
export const PARTITION_CM = 20;
/** La plus courte que le serveur accepte. */
const MIN_LENGTH_CM = 20;
const NEW_LENGTH_CM = 200;
/** Sans alignement proche, un bout se pose sur ce pas. */
const SNAP_CM = 5;

/** Une salle et ce qui la divise. */
export interface WalledRoom extends FloorSize {
  readonly partitions?: readonly SeatingPartition[] | undefined;
  readonly blocks?: readonly SeatingBlock[] | undefined;
}

export type PartitionEnd = "start" | "end";

export function startOf({ startXCm, startYCm }: SeatingPartition): FloorPoint {
  return { xCm: startXCm, yCm: startYCm };
}

export function endOf({ endXCm, endYCm }: SeatingPartition): FloorPoint {
  return { xCm: endXCm, yCm: endYCm };
}

function between(number: number, start: FloorPoint, end: FloorPoint): SeatingPartition {
  return {
    number,
    startXCm: Math.round(start.xCm),
    startYCm: Math.round(start.yCm),
    endXCm: Math.round(end.xCm),
    endYCm: Math.round(end.yCm),
  };
}

/** Comme le serveur : en centimètres entiers, jamais plus que le trait. */
export function partitionLength(partition: SeatingPartition): number {
  const [start, end] = [startOf(partition), endOf(partition)];
  return Math.floor(Math.hypot(end.xCm - start.xCm, end.yCm - start.yCm));
}

/** De 0 à 359 ; 0 : vers la droite, 90 : vers le bas. */
export function partitionAngle(partition: SeatingPartition): number {
  const [start, end] = [startOf(partition), endOf(partition)];
  const angle = (Math.atan2(end.yCm - start.yCm, end.xCm - start.xCm) * 180) / Math.PI;
  return (Math.round(angle) + 360) % 360;
}

function middleOf(partition: SeatingPartition): FloorPoint {
  const [start, end] = [startOf(partition), endOf(partition)];
  return { xCm: (start.xCm + end.xCm) / 2, yCm: (start.yCm + end.yCm) / 2 };
}

/** Ce qu'elle prend au sol. */
export function partitionFootprint(partition: SeatingPartition): Footprint {
  const [start, end] = [startOf(partition), endOf(partition)];
  return {
    shape: "rectangle",
    ...middleOf(partition),
    widthCm: Math.hypot(end.xCm - start.xCm, end.yCm - start.yCm),
    lengthCm: PARTITION_CM,
    rotationDeg: (Math.atan2(end.yCm - start.yCm, end.xCm - start.xCm) * 180) / Math.PI,
  };
}

/** Droites, elles servent de repère et de butée aux cotes ; en biais, elles tromperaient. */
export function straightFootprints(partitions: readonly SeatingPartition[]): readonly Footprint[] {
  return partitions
    .filter(({ startXCm, startYCm, endXCm, endYCm }) => startXCm === endXCm || startYCm === endYCm)
    .map(partitionFootprint);
}

/** Une cloison neuve, couchée, sous le pointeur ; son numéro suit le plus grand. */
export function newPartition(at: FloorPoint, room: WalledRoom, reachCm = 0): SeatingPartition {
  const numbers = (room.partitions ?? []).map(({ number }) => number);
  const half = Math.min(NEW_LENGTH_CM, room.widthCm) / 2;
  const drawn = between(
    Math.max(0, ...numbers) + 1,
    { xCm: at.xCm - half, yCm: at.yCm },
    { xCm: at.xCm + half, yCm: at.yCm },
  );
  return movedBy(drawn, { xCm: 0, yCm: 0 }, room, reachCm);
}

/** Déplacée d'un bloc : elle garde longueur et angle, ses bouts s'aimantent. */
export function movedBy(
  partition: SeatingPartition,
  by: FloorPoint,
  room: WalledRoom,
  reachCm: number,
): SeatingPartition {
  const [start, end] = [startOf(partition), endOf(partition)];
  const { xs, ys } = linesAround(partition.number, room);
  const dx = shifted([start.xCm, end.xCm], by.xCm, room.widthCm, xs, reachCm);
  const dy = shifted([start.yCm, end.yCm], by.yCm, room.lengthCm, ys, reachCm);
  return between(
    partition.number,
    { xCm: start.xCm + dx, yCm: start.yCm + dy },
    { xCm: end.xCm + dx, yCm: end.yCm + dy },
  );
}

/** De combien bouger sur un axe : entre les murs, jusqu'à la ligne la plus proche. */
function shifted(
  ends: readonly [number, number],
  by: number,
  size: number,
  lines: readonly number[],
  reachCm: number,
): number {
  const low = -Math.min(...ends);
  const high = size - Math.max(...ends);
  const inside = (value: number): number =>
    low > high ? low : Math.min(Math.max(value, low), high);
  const wanted = inside(by);
  const [nearest] = lines
    .flatMap((line) => ends.map((end) => line - end))
    .filter((shift) => shift >= low && shift <= high && Math.abs(shift - wanted) <= reachCm)
    .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
  return nearest ?? wanted;
}

/**
 * Un bout étiré : sur un bout voisin, sinon droit, sinon sur un mur ou l'aplomb d'une
 * autre cloison. Trop courte, elle reste comme elle était.
 */
export function stretched(
  partition: SeatingPartition,
  end: PartitionEnd,
  wanted: FloorPoint,
  room: WalledRoom,
  reachCm: number,
): SeatingPartition {
  const fixed = end === "start" ? endOf(partition) : startOf(partition);
  const inside = {
    xCm: Math.min(Math.max(wanted.xCm, 0), room.widthCm),
    yCm: Math.min(Math.max(wanted.yCm, 0), room.lengthCm),
  };
  const point = snappedEnd(partition.number, fixed, inside, room, reachCm);
  const next =
    end === "start"
      ? between(partition.number, point, fixed)
      : between(partition.number, fixed, point);
  return partitionLength(next) < MIN_LENGTH_CM ? partition : next;
}

function snappedEnd(
  number: number,
  fixed: FloorPoint,
  at: FloorPoint,
  room: WalledRoom,
  reachCm: number,
): FloorPoint {
  if (reachCm <= 0) {
    return at;
  }
  const corner = othersOf(number, room)
    .flatMap((other) => [startOf(other), endOf(other)])
    .find(({ xCm, yCm }) => Math.hypot(xCm - at.xCm, yCm - at.yCm) <= reachCm);
  if (corner !== undefined) {
    return corner;
  }
  const { xs, ys } = linesAround(number, room);
  const along = (value: number, own: number, lines: readonly number[]): number => {
    const [nearest] = [own, ...lines]
      .filter((line) => Math.abs(line - value) <= reachCm)
      .sort((a, b) => Math.abs(a - value) - Math.abs(b - value));
    return nearest ?? Math.round(value / SNAP_CM) * SNAP_CM;
  };
  return { xCm: along(at.xCm, fixed.xCm, xs), yCm: along(at.yCm, fixed.yCm, ys) };
}

function othersOf(number: number, room: WalledRoom): readonly SeatingPartition[] {
  return (room.partitions ?? []).filter((other) => other.number !== number);
}

/** Les murs, leur milieu, et l'aplomb de chaque bout des autres. */
function linesAround(
  number: number,
  room: WalledRoom,
): { readonly xs: readonly number[]; readonly ys: readonly number[] } {
  const others = othersOf(number, room);
  return {
    xs: [
      0,
      room.widthCm / 2,
      room.widthCm,
      ...others.flatMap(({ startXCm, endXCm }) => [startXCm, endXCm]),
    ],
    ys: [
      0,
      room.lengthCm / 2,
      room.lengthCm,
      ...others.flatMap(({ startYCm, endYCm }) => [startYCm, endYCm]),
    ],
  };
}

/** Autour de son milieu ; elle se décale, ou se raccourcit, pour rester entre les murs. */
export function turnedTo(
  partition: SeatingPartition,
  angleDeg: number,
  room: WalledRoom,
): SeatingPartition {
  return laid(partition, partitionLength(partition), angleDeg, room);
}

export function resizedTo(
  partition: SeatingPartition,
  lengthCm: number,
  room: WalledRoom,
): SeatingPartition {
  return laid(partition, Math.max(lengthCm, MIN_LENGTH_CM), exactAngle(partition), room);
}

function exactAngle(partition: SeatingPartition): number {
  return partitionFootprint(partition).rotationDeg;
}

function laid(
  partition: SeatingPartition,
  lengthCm: number,
  angleDeg: number,
  room: WalledRoom,
): SeatingPartition {
  const angle = (angleDeg * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const fits = Math.min(
    lengthCm,
    Math.abs(cos) < 1e-9 ? lengthCm : room.widthCm / Math.abs(cos),
    Math.abs(sin) < 1e-9 ? lengthCm : room.lengthCm / Math.abs(sin),
  );
  const middle = middleOf(partition);
  const half = { xCm: (cos * fits) / 2, yCm: (sin * fits) / 2 };
  const centre = {
    xCm: Math.min(Math.max(middle.xCm, Math.abs(half.xCm)), room.widthCm - Math.abs(half.xCm)),
    yCm: Math.min(Math.max(middle.yCm, Math.abs(half.yCm)), room.lengthCm - Math.abs(half.yCm)),
  };
  return between(
    partition.number,
    { xCm: centre.xCm - half.xCm, yCm: centre.yCm - half.yCm },
    { xCm: centre.xCm + half.xCm, yCm: centre.yCm + half.yCm },
  );
}

/** Les champs du contrat, dans un ordre fixe. */
export function partitionOf(partition: SeatingPartition): SeatingPartition {
  return between(partition.number, startOf(partition), endOf(partition));
}

/** Une cloison qui traverse une table, ou qui sort d'un espace rétréci. */
export function partitionWarnings(
  tables: readonly SeatingTableLayout[],
  room: WalledRoom,
): readonly LayoutWarning[] {
  return (room.partitions ?? []).flatMap((partition) => {
    const crossed = tables
      .filter((table) => overlaps(partitionFootprint(partition), withChairs(table)))
      .map(({ number }) => number);
    const { startXCm, endXCm, startYCm, endYCm, number } = partition;
    const out =
      Math.max(startXCm, endXCm) > room.widthCm || Math.max(startYCm, endYCm) > room.lengthCm;
    return [
      ...(out
        ? [{ numbers: new Set<number>(), message: `La cloison ${number} dépasse de l’espace.` }]
        : []),
      ...(crossed.length === 0
        ? []
        : [
            {
              numbers: new Set(crossed),
              message: `La cloison ${number} touche ${crossed.length > 1 ? "les tables" : "la table"} ${crossed.join(", ")}, chaises comprises.`,
            },
          ]),
    ];
  });
}
