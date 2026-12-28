import {
  InvalidPartitionError,
  PartitionNumberTakenError,
  TooManyPartitionsError,
} from "./layout-errors.js";
import type { Floor } from "./table-layout.js";

/** Une cloison droite, d'un point à l'autre ; une porte la désigne par son numéro. */
export interface Partition {
  readonly number: number;
  readonly startXCm: number;
  readonly startYCm: number;
  readonly endXCm: number;
  readonly endYCm: number;
}

const MIN_LENGTH_CM = 20;
const MAX_NUMBER = 9_999;
const MAX_PARTITIONS = 60;

/**
 * Des cloisons dans l'espace, chacune à son numéro. Une table posée dessus se signale à
 * l'écran, elle ne se refuse pas.
 *
 * @throws {TooManyPartitionsError}
 * @throws {PartitionNumberTakenError}
 * @throws {InvalidPartitionError}
 */
export function checkedPartitions(
  partitions: readonly Partition[],
  floor: Floor,
): readonly Partition[] {
  if (partitions.length > MAX_PARTITIONS) {
    throw new TooManyPartitionsError(MAX_PARTITIONS);
  }
  const numbers = new Set<number>();
  return partitions.map((partition) => {
    if (numbers.has(partition.number)) {
      throw new PartitionNumberTakenError(partition.number);
    }
    numbers.add(partition.number);
    return checkedPartition(partition, floor);
  });
}

function checkedPartition(partition: Partition, floor: Floor): Partition {
  const { number, startXCm, startYCm, endXCm, endYCm } = partition;
  if (!within(number, 1, MAX_NUMBER)) {
    throw new InvalidPartitionError(
      `Le numéro d'une cloison est un nombre entier, de 1 à ${String(MAX_NUMBER)}.`,
    );
  }
  const inside =
    [startXCm, endXCm].every((x) => within(x, 0, floor.widthCm)) &&
    [startYCm, endYCm].every((y) => within(y, 0, floor.lengthCm));
  if (!inside) {
    throw new InvalidPartitionError(
      `Cloison ${String(number)} : elle sort de l'espace. Déplacez-la, ou raccourcissez-la.`,
    );
  }
  if (lengthOf(partition) < MIN_LENGTH_CM) {
    throw new InvalidPartitionError(
      `Cloison ${String(number)} : elle mesure au moins ${String(MIN_LENGTH_CM)} centimètres.`,
    );
  }
  return partitionOf(partition);
}

/** En centimètres entiers, jamais plus long que le trait. */
export function lengthOf({ startXCm, startYCm, endXCm, endYCm }: Partition): number {
  return Math.floor(Math.hypot(endXCm - startXCm, endYCm - startYCm));
}

export function samePartitions(a: readonly Partition[], b: readonly Partition[]): boolean {
  return JSON.stringify(a.map(partitionOf)) === JSON.stringify(b.map(partitionOf));
}

/** Les seuls champs du dessin, dans un ordre fixe. */
function partitionOf({ number, startXCm, startYCm, endXCm, endYCm }: Partition): Partition {
  return { number, startXCm, startYCm, endXCm, endYCm };
}

function within(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}
