import { BlockNumberTakenError, InvalidBlockError, TooManyBlocksError } from "./layout-errors.js";
import type { Floor } from "./table-layout.js";

/** Un bar et un meuble prennent le sol ; une zone se garde libre ; une pièce close est hors jeu. */
export const BLOCK_KINDS = ["bar", "furniture", "zone", "closed"] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

/** Le remplissage, au goût de chacun : aucune règle n'en dépend. */
export const BLOCK_TEXTURES = ["plain", "dots", "stripes", "hatching", "grid"] as const;
export type BlockTexture = (typeof BLOCK_TEXTURES)[number];

/** Une branche au bout d'un bloc : une fait un L, deux un U. */
export interface BlockArm {
  readonly lengthCm: number;
  readonly angleDeg: number;
  readonly radiusCm: number;
}

/** Un point d'un contour libre, depuis le centre du bloc, et ses deux poignées. */
export interface OutlineNode {
  readonly xCm: number;
  readonly yCm: number;
  readonly inXCm: number;
  readonly inYCm: number;
  readonly outXCm: number;
  readonly outYCm: number;
}

/** Un rectangle posé dans l'espace, un L ou un U ; `xCm`, `yCm` : le centre de son corps. */
export interface Block {
  readonly number: number;
  readonly kind: BlockKind;
  readonly name: string;
  readonly xCm: number;
  readonly yCm: number;
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly rotationDeg: number;
  readonly leftArm: BlockArm | null;
  readonly rightArm: BlockArm | null;
  readonly texture: BlockTexture;
  /** Un contour libre ; vide : la forme est celle du corps et de ses branches. */
  readonly outline: readonly OutlineNode[];
}

const LABELS: Readonly<Record<BlockKind, string>> = {
  bar: "Bar",
  furniture: "Meuble",
  zone: "Zone",
  closed: "Zone non concernée",
};
const SIDE = { min: 10, max: 20_000 } as const;
const ANGLE = { min: 45, max: 170 } as const;
/** À 90°, la tangente ne tombe pas juste : un milliardième ne refuse rien. */
const ROUNDING_CM = 1e-6;
const NODES = { min: 3, max: 60 } as const;
/** Le rectangle s'arrondit au centimètre : un point peut le dépasser d'autant. */
const BOX_SLACK_CM = 2;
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
  const flaw = block.outline.length === 0 ? armsFlaw(block) : outlineFlaw(block);
  if (flaw !== null) {
    refuse(flaw);
  }
  return blockOf({ ...block, name });
}

/** Ce qui empêche le contour d'être celui de ce bloc ; `null` : rien. */
function outlineFlaw({ outline, leftArm, rightArm, widthCm, lengthCm }: Block): string | null {
  if (leftArm !== null || rightArm !== null) {
    return "un contour libre n'a pas de branches. Choisissez l'un ou l'autre.";
  }
  if (outline.length < NODES.min || outline.length > NODES.max) {
    return `son contour a de ${String(NODES.min)} à ${String(NODES.max)} points.`;
  }
  const inBox = outline.every(
    ({ xCm, yCm }) =>
      Math.abs(xCm) <= widthCm / 2 + BOX_SLACK_CM && Math.abs(yCm) <= lengthCm / 2 + BOX_SLACK_CM,
  );
  const whole = outline.every(({ xCm, yCm, inXCm, inYCm, outXCm, outYCm }) =>
    [xCm, yCm, inXCm, inYCm, outXCm, outYCm].every((cm) => within(cm, -SIDE.max, SIDE.max)),
  );
  return inBox && whole ? null : "son contour sort de ses dimensions. Reprenez-en un point.";
}

function nodeOf({ xCm, yCm, inXCm, inYCm, outXCm, outYCm }: OutlineNode): OutlineNode {
  return { xCm, yCm, inXCm, inYCm, outXCm, outYCm };
}

/** Ce qui empêche les branches de tenir au corps ; `null` : rien. */
function armsFlaw(block: Block): string | null {
  const arms = [block.leftArm, block.rightArm].filter((arm) => arm !== null);
  for (const arm of arms) {
    if (!within(arm.angleDeg, ANGLE.min, ANGLE.max)) {
      return `l'angle d'une branche va de ${String(ANGLE.min)} à ${String(ANGLE.max)} degrés.`;
    }
    // En deçà, le creux tomberait hors de la branche.
    if (
      !within(arm.lengthCm, SIDE.min, SIDE.max) ||
      arm.lengthCm + ROUNDING_CM < block.lengthCm / halfTan(arm)
    ) {
      return "une branche est trop courte pour sa profondeur et son angle. Allongez-la.";
    }
    if (
      !within(arm.radiusCm, 0, SIDE.max) ||
      arm.radiusCm / halfTan(arm) > arm.lengthCm + ROUNDING_CM
    ) {
      return "l'arrondi d'un coin est plus grand que sa branche. Réduisez-le.";
    }
  }
  const taken = (cmOf: (arm: BlockArm) => number) =>
    arms.reduce((sum, arm) => sum + cmOf(arm) / halfTan(arm), 0);
  if (block.widthCm + ROUNDING_CM < taken(() => block.lengthCm)) {
    return "son corps est trop court pour ses branches. Allongez-le.";
  }
  if (block.widthCm + ROUNDING_CM < taken(({ radiusCm }) => radiusCm)) {
    return "les arrondis de ses coins ne tiennent pas dans son corps. Réduisez-les.";
  }
  return null;
}

function halfTan({ angleDeg }: BlockArm): number {
  return Math.tan((angleDeg * Math.PI) / 360);
}

export function sameBlocks(a: readonly Block[], b: readonly Block[]): boolean {
  return JSON.stringify(a.map(blockOf)) === JSON.stringify(b.map(blockOf));
}

/** Les seuls champs du dessin, dans un ordre fixe. */
function blockOf(block: Block): Block {
  const { number, kind, name, xCm, yCm, widthCm, lengthCm, rotationDeg, texture } = block;
  const [leftArm, rightArm] = [armOf(block.leftArm), armOf(block.rightArm)];
  return {
    number,
    kind,
    name,
    xCm,
    yCm,
    widthCm,
    lengthCm,
    rotationDeg,
    leftArm,
    rightArm,
    texture,
    outline: block.outline.map(nodeOf),
  };
}

function armOf(arm: BlockArm | null): BlockArm | null {
  return arm === null
    ? null
    : { lengthCm: arm.lengthCm, angleDeg: arm.angleDeg, radiusCm: arm.radiusCm };
}

function within(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}
