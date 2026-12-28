import type { SeatingTableFurniture, SeatingTableLayout } from "@lfd/backoffice-contracts";

import {
  type FloorPoint,
  liesAcross,
  localChairsOf,
  localTo,
  placed,
  seatsBySide,
} from "./geometry";

export const MAX_SECTIONS = 6;
/** La largeur qu'on compte d'ordinaire pour une personne à table. */
const USUAL_SPACE_CM = 60;

type Sections = SeatingTableLayout["sections"];

/** Une partie à peindre sur le plateau. */
export interface DrawnSection {
  readonly number: number;
  readonly name: string;
  /** Dans le repère de la table, avant sa rotation. */
  readonly path: string;
  /** Où écrire son nom, autour du centre de la table, rotation comprise. */
  readonly label: FloorPoint;
}

/** « A », « B »… à partir de 1. */
export function sectionName(sectionNumber: number): string {
  return String.fromCharCode("A".charCodeAt(0) + sectionNumber - 1);
}

/** `null` : la table est d'un seul tenant. */
export function sectionOf(sections: Sections, seatNumber: number): number | null {
  const index = sections.findIndex((seats) => seats.includes(seatNumber));
  return index === -1 ? null : index + 1;
}

/** Des parts aussi égales que possible, les plus grandes d'abord. */
export function evenSizes(seats: number, parts: number): readonly number[] {
  return Array.from(
    { length: parts },
    (_, index) => Math.floor(seats / parts) + (index < seats % parts ? 1 : 0),
  );
}

/**
 * Les places de chaque partie : on coupe une table rectangulaire en travers de sa
 * longueur, les deux côtés d'une partie se font donc face ; une ronde, en quartiers.
 * `null` : une partie est vide, ou le compte n'y est pas.
 */
export function sectionsFrom(
  table: SeatingTableFurniture,
  sizes: readonly number[],
): Sections | null {
  if (sizes.length < 2) {
    return [];
  }
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (sizes.length > MAX_SECTIONS || sizes.some((size) => size < 1) || total !== table.seats) {
    return null;
  }
  const seats = seatsAlong(table);
  const starts = startsOf(sizes);
  return sizes.map((size, index) => {
    const start = starts[index] ?? 0;
    return seats.slice(start, start + size).sort((a, b) => a - b);
  });
}

/** Les places d'un bout de la table à l'autre. */
function seatsAlong(table: SeatingTableFurniture): readonly number[] {
  const across = liesAcross(table);
  const chairs = localChairsOf(table);
  if (table.shape === "round") {
    return chairs.map(({ number }) => number);
  }
  // Au centimètre : deux chaises face à face sont à la même hauteur.
  const at = ({ xCm, yCm }: FloorPoint): number => Math.round(across ? xCm : yCm);
  const side = ({ xCm, yCm }: FloorPoint): number => (across ? yCm : xCm);
  return [...chairs].sort((a, b) => at(a) - at(b) || side(a) - side(b)).map(({ number }) => number);
}

function startsOf(sizes: readonly number[]): readonly number[] {
  return sizes.map((_, index) => sizes.slice(0, index).reduce((sum, size) => sum + size, 0));
}

export function drawnSections(table: SeatingTableLayout): readonly DrawnSection[] {
  const sizes = table.sections.map((seats) => seats.length);
  const starts = startsOf(sizes);
  return sizes.map((size, index) => {
    const start = starts[index] ?? 0;
    const { path, middle } =
      table.shape === "round"
        ? quarter(table, start, start + size)
        : band(table, start / table.seats, (start + size) / table.seats);
    const inRoom = placed(table, middle);
    return {
      number: index + 1,
      name: sectionName(index + 1),
      path,
      label: { xCm: inRoom.xCm - table.xCm, yCm: inRoom.yCm - table.yCm },
    };
  });
}

interface Slice {
  readonly path: string;
  readonly middle: FloorPoint;
}

/** Une bande en travers, de `from` à `to` (de 0 à 1) le long du grand côté. */
function band(table: SeatingTableLayout, from: number, to: number): Slice {
  const { widthCm, lengthCm } = table;
  const across = liesAcross(table);
  const [left, right] = across
    ? [(from - 0.5) * widthCm, (to - 0.5) * widthCm]
    : [-widthCm / 2, widthCm / 2];
  const [top, bottom] = across
    ? [-lengthCm / 2, lengthCm / 2]
    : [(from - 0.5) * lengthCm, (to - 0.5) * lengthCm];
  return {
    path: `M${left} ${top}H${right}V${bottom}H${left}Z`,
    middle: { xCm: (left + right) / 2, yCm: (top + bottom) / 2 },
  };
}

/** Un quartier, coupé entre deux chaises. */
function quarter({ widthCm, seats }: SeatingTableLayout, from: number, to: number): Slice {
  const radius = widthCm / 2;
  const angleAt = (seat: number): number => ((seat - 0.5) / seats) * 2 * Math.PI;
  const at = (angle: number, distance: number): FloorPoint => ({
    xCm: distance * Math.sin(angle),
    yCm: -distance * Math.cos(angle),
  });
  const start = at(angleAt(from), radius);
  const end = at(angleAt(to), radius);
  const large = to - from > seats / 2 ? 1 : 0;
  return {
    path: `M0 0L${start.xCm} ${start.yCm}A${radius} ${radius} 0 ${large} 1 ${end.xCm} ${end.yCm}Z`,
    middle: at(angleAt((from + to) / 2), radius * 0.6),
  };
}

/** La partie sous ce point de la salle ; `null` : la table est d'un seul tenant. */
export function sectionAt(table: SeatingTableLayout, point: FloorPoint): number | null {
  if (table.sections.length === 0) {
    return null;
  }
  const local = localTo(table, point);
  const seat = table.shape === "round" ? turnTo(table, local) : lengthTo(table, local);
  let reached = 0;
  for (const [index, seats] of table.sections.entries()) {
    reached += seats.length;
    if (seat < reached) {
      return index + 1;
    }
  }
  return table.sections.length;
}

function turnTo({ seats }: SeatingTableLayout, { xCm, yCm }: FloorPoint): number {
  const turn = (Math.atan2(xCm, -yCm) / (2 * Math.PI) + 1) % 1;
  return (turn * seats + 0.5) % seats;
}

function lengthTo(table: SeatingTableLayout, { xCm, yCm }: FloorPoint): number {
  const share = liesAcross(table) ? xCm / table.widthCm : yCm / table.lengthCm;
  return (share + 0.5) * table.seats;
}

/**
 * La largeur de table de chaque convive, en centimètres, au côté le plus serré. Une
 * place désactivée laisse la sienne à ses voisins.
 */
export function spacePerGuestCm(
  table: SeatingTableFurniture,
  closedSeats: readonly number[] = [],
): number {
  const { widthCm, lengthCm, seats } = table;
  const open = (seat: number): boolean => !closedSeats.includes(seat);
  const numbers = Array.from({ length: seats }, (_, index) => index + 1);
  if (table.shape === "round") {
    return Math.floor((Math.PI * widthCm) / Math.max(1, numbers.filter(open).length));
  }
  const counts = seatsBySide(table);
  const starts = startsOf(counts);
  const spaces = [widthCm, lengthCm, widthCm, lengthCm].flatMap((side, index) => {
    const start = starts[index] ?? 0;
    const seated = numbers.slice(start, start + (counts[index] ?? 0)).filter(open).length;
    return seated === 0 ? [] : [side / seated];
  });
  return spaces.length === 0 ? 0 : Math.floor(Math.min(...spaces));
}

/** « 60 cm par convive », et ce qu'il faut en penser. */
export function spaceLabel(
  table: SeatingTableFurniture,
  closedSeats: readonly number[] = [],
): { readonly text: string; readonly tight: boolean } {
  const space = spacePerGuestCm(table, closedSeats);
  const tight = space < USUAL_SPACE_CM;
  const usual = tight ? ` C’est serré : on compte d’ordinaire ${USUAL_SPACE_CM} cm.` : "";
  return { text: `${space} cm de table par convive.${usual}`, tight };
}
