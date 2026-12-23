import { InvalidDoorError, TooManyDoorsError } from "./layout-errors.js";
import type { Floor } from "./table-layout.js";

export const WALLS = ["top", "right", "bottom", "left"] as const;
export type Wall = (typeof WALLS)[number];

/** Une porte dans un mur ; `atCm` : son milieu, depuis le coin gauche ou haut du mur. */
export interface Door {
  readonly name: string;
  readonly wall: Wall;
  readonly atCm: number;
  readonly widthCm: number;
}

/** Un sol et ce qui est pris dans ses murs. */
export interface DecoratedFloor extends Floor {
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
export function checkedDoors(doors: readonly Door[], floor: Floor): readonly Door[] {
  if (doors.length > MAX_DOORS) {
    throw new TooManyDoorsError(MAX_DOORS);
  }
  return doors.map((door, index) => checkedDoor(door, index + 1, floor));
}

function checkedDoor(door: Door, rank: number, floor: Floor): Door {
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
  const wallCm = wall === "top" || wall === "bottom" ? floor.widthCm : floor.lengthCm;
  if (!Number.isSafeInteger(atCm) || 2 * atCm < widthCm || 2 * atCm + widthCm > 2 * wallCm) {
    refuse("elle dépasse de son mur. Déplacez-la, ou réduisez sa largeur.");
  }
  return { name, wall, atCm, widthCm };
}

export function sameDoors(a: readonly Door[], b: readonly Door[]): boolean {
  const plain = (doors: readonly Door[]) =>
    JSON.stringify(doors.map(({ name, wall, atCm, widthCm }) => [name, wall, atCm, widthCm]));
  return plain(a) === plain(b);
}
