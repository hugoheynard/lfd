import { BlockNumberTakenError, InvalidBlockError, TooManyBlocksError } from "./layout-errors.js";
import type { Floor } from "./table-layout.js";

/** Un bar et un meuble prennent le sol ; une zone se garde libre. */
export const BLOCK_KINDS = ["bar", "furniture", "zone"] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

/** Un rectangle posé dans l'espace ; `xCm`, `yCm` : son centre. */
export interface Block {
  readonly number: number;
  readonly kind: BlockKind;
  readonly name: string;
  readonly xCm: number;
  readonly yCm: number;
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly rotationDeg: number;
}

const LABELS: Readonly<Record<BlockKind, string>> = {
  bar: "Bar",
  furniture: "Meuble",
  zone: "Zone",
};
const SIDE = { min: 10, max: 20_000 } as const;
const MAX_NUMBER = 9_999;
const MAX_NAME = 60;
const MAX_BLOCKS = 80;

/**
 * Des bars, meubles et zones, chacun à son numéro. Comme une table, seul le CENTRE doit
 * être dans l'espace : tourné contre un mur, un coin dépasse sans que ce soit faux.
 *
 * @throws {TooManyBlocksError}
 * @throws {BlockNumberTakenError}
 * @throws {InvalidBlockError}
 */
export function checkedBlocks(blocks: readonly Block[], floor: Floor): readonly Block[] {
  if (blocks.length > MAX_BLOCKS) {
    throw new TooManyBlocksError(MAX_BLOCKS);
  }
  const numbers = new Set<number>();
  return blocks.map((block) => {
    if (numbers.has(block.number)) {
      throw new BlockNumberTakenError(block.number);
    }
    numbers.add(block.number);
    return checkedBlock(block, floor);
  });
}

function checkedBlock(block: Block, floor: Floor): Block {
  const name = block.name.trim();
  const refuse = (rule: string): never => {
    const label = name === "" ? `${LABELS[block.kind]} ${String(block.number)}` : name;
    throw new InvalidBlockError(`${label} : ${rule}`);
  };
  if (!within(block.number, 1, MAX_NUMBER)) {
    refuse(`son numéro est un nombre entier, de 1 à ${String(MAX_NUMBER)}.`);
  }
  if (name.length > MAX_NAME) {
    refuse(`son nom a ${String(MAX_NAME)} caractères au plus.`);
  }
  if (![block.widthCm, block.lengthCm].every((side) => within(side, SIDE.min, SIDE.max))) {
    refuse(`ses côtés vont de ${String(SIDE.min)} centimètres à ${String(SIDE.max / 100)} mètres.`);
  }
  if (!within(block.rotationDeg, 0, 359)) {
    refuse("sa rotation va de 0 à 359 degrés.");
  }
  if (!within(block.xCm, 0, floor.widthCm) || !within(block.yCm, 0, floor.lengthCm)) {
    refuse("son centre doit être dans l'espace.");
  }
  return blockOf({ ...block, name });
}

export function sameBlocks(a: readonly Block[], b: readonly Block[]): boolean {
  return JSON.stringify(a.map(blockOf)) === JSON.stringify(b.map(blockOf));
}

/** Les seuls champs du dessin, dans un ordre fixe. */
function blockOf(block: Block): Block {
  const { number, kind, name, xCm, yCm, widthCm, lengthCm, rotationDeg } = block;
  return { number, kind, name, xCm, yCm, widthCm, lengthCm, rotationDeg };
}

function within(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}
