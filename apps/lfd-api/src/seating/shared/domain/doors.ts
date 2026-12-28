import type { Block } from "./blocks.js";
import { InvalidDoorError, TooManyDoorsError } from "./layout-errors.js";
import { lengthOf, type Partition } from "./partitions.js";
import type { Floor } from "./table-layout.js";

export const WALLS = ["top", "right", "bottom", "left"] as const;
export type Wall = (typeof WALLS)[number];

/** Une porte dans un mur ou une cloison ; `atCm` : son milieu, depuis le début du mur. */
export interface Door {
  readonly name: string;
  /** Un mur, ou le numéro d'une cloison. */
  readonly wall: Wall | number;
  readonly atCm: number;
  readonly widthCm: number;
  /** Sur une cloison : elle s'ouvre de l'autre côté. */
  readonly flipped: boolean;
  /** Une sortie de secours : une règle de l'écran, qui signale ; rien ne se refuse ici. */
  readonly emergency: boolean;
}

/** Un sol et ce qui est pris dans ses murs. */
export interface DecoratedFloor extends Floor {
  readonly partitions: readonly Partition[];
  readonly blocks: readonly Block[];
  readonly doors: readonly Door[];
}

const WIDTH = { min: 50, max: 600 } as const;
const MAX_NAME = 60;
const MAX_DOORS = 40;

/**
 * Des portes qui tiennent chacune dans son mur. Deux portes qui se chevauchent, ou une
 * table devant, se signalent à l'écran : elles ne se refusent pas.
 *
 * @throws {TooManyDoorsError}
 * @throws {InvalidDoorError}
 */
export function checkedDoors(
  doors: readonly Door[],
  floor: Floor,
  partitions: readonly Partition[],
): readonly Door[] {
  if (doors.length > MAX_DOORS) {
    throw new TooManyDoorsError(MAX_DOORS);
  }
  return doors.map((door, index) => checkedDoor(door, index + 1, floor, partitions));
}

function checkedDoor(
  door: Door,
  rank: number,
  floor: Floor,
  partitions: readonly Partition[],
): Door {
  const { wall, atCm, widthCm } = door;
  const name = door.name.trim();
  const refuse = (rule: string): never => {
    throw new InvalidDoorError(`${name === "" ? `Porte ${String(rank)}` : name} : ${rule}`);
  };
  if (name.length > MAX_NAME) {
    refuse(`son nom a ${String(MAX_NAME)} caractères au plus.`);
  }
  if (!Number.isSafeInteger(widthCm) || widthCm < WIDTH.min || widthCm > WIDTH.max) {
    refuse(`sa largeur va de ${String(WIDTH.min)} à ${String(WIDTH.max)} centimètres.`);
  }
  const wallCm = wallLength(wall, floor, partitions);
  if (wallCm === null) {
    return refuse("sa cloison n'existe plus. Retirez la porte, ou posez-la ailleurs.");
  }
  if (!Number.isSafeInteger(atCm) || 2 * atCm < widthCm || 2 * atCm + widthCm > 2 * wallCm) {
    refuse("elle dépasse de son mur. Déplacez-la, ou réduisez sa largeur.");
  }
  // Dans un mur, elle s'ouvre toujours vers l'intérieur.
  const flipped = typeof wall === "number" && door.flipped;
  return { name, wall, atCm, widthCm, flipped, emergency: door.emergency };
}

/** `null` : une cloison inconnue. */
function wallLength(
  wall: Wall | number,
  floor: Floor,
  partitions: readonly Partition[],
): number | null {
  if (typeof wall === "number") {
    const partition = partitions.find(({ number }) => number === wall);
    return partition === undefined ? null : lengthOf(partition);
  }
  return wall === "top" || wall === "bottom" ? floor.widthCm : floor.lengthCm;
}

export function sameDoors(a: readonly Door[], b: readonly Door[]): boolean {
  const plain = (doors: readonly Door[]) =>
    JSON.stringify(
      doors.map(({ name, wall, atCm, widthCm, flipped, emergency }) => [
        name,
        wall,
        atCm,
        widthCm,
        flipped,
        emergency,
      ]),
    );
  return plain(a) === plain(b);
}
