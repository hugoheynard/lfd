import { InvalidSizeCurveError } from "../errors/sales-plan-errors.js";

const SIZES_MAX = 60;
const WEIGHT_MAX = 10_000;

/** La part d'une taille, relative aux autres : 1 / 2 / 2 / 1. */
export interface SizeWeight {
  readonly sizeCode: string;
  readonly weight: number;
}

export interface SizeCurveSnapshot {
  readonly categoryId: string;
  readonly weights: readonly SizeWeight[];
  /** `null` : en vigueur. */
  readonly withdrawnAt: Date | null;
}

/**
 * **La courbe de tailles saisie d'une catégorie** (`plan-stock.md`,
 * § 10.3 bis) : elle sert tant qu'aucune saison passée n'en donne une. Au moins
 * une taille, chacune une seule fois. Retirée, elle reste écrite.
 */
export class SizeCurve {
  private constructor(
    readonly categoryId: string,
    private weights: readonly SizeWeight[],
    private withdrawnAt: Date | null,
  ) {}

  /** @throws {InvalidSizeCurveError} */
  static set(categoryId: string, weights: readonly SizeWeight[]): SizeCurve {
    return new SizeCurve(categoryId, checked(weights), null);
  }

  static rehydrate({ categoryId, weights, withdrawnAt }: SizeCurveSnapshot): SizeCurve {
    return new SizeCurve(categoryId, checked(weights), withdrawnAt);
  }

  /** @returns `false` si cette courbe est déjà en vigueur. */
  change(weights: readonly SizeWeight[]): boolean {
    const next = checked(weights);
    if (this.withdrawnAt === null && sameWeights(next, this.weights)) {
      return false;
    }
    this.weights = next;
    this.withdrawnAt = null;
    return true;
  }

  /** @returns `false` si elle l'était déjà. */
  withdraw(at: Date): boolean {
    if (this.withdrawnAt !== null) {
      return false;
    }
    this.withdrawnAt = at;
    return true;
  }

  toPersistence(): SizeCurveSnapshot {
    const { categoryId, weights, withdrawnAt } = this;
    return { categoryId, weights, withdrawnAt };
  }
}

function checked(weights: readonly SizeWeight[]): readonly SizeWeight[] {
  const trimmed = weights.map(({ sizeCode, weight }) => ({ sizeCode: sizeCode.trim(), weight }));
  const codes = new Set(trimmed.map(({ sizeCode }) => sizeCode));
  const valid =
    codes.size > 0 &&
    codes.size <= SIZES_MAX &&
    codes.size === trimmed.length &&
    !codes.has("") &&
    trimmed.every(({ weight }) => Number.isInteger(weight) && weight >= 1 && weight <= WEIGHT_MAX);
  if (!valid) {
    throw new InvalidSizeCurveError(SIZES_MAX, WEIGHT_MAX);
  }
  return trimmed;
}

/** Sans égard à l'ordre : c'est la grille du catalogue qui range les tailles. */
function sameWeights(a: readonly SizeWeight[], b: readonly SizeWeight[]): boolean {
  const known = new Map(b.map(({ sizeCode, weight }) => [sizeCode, weight]));
  return a.length === b.length && a.every(({ sizeCode, weight }) => known.get(sizeCode) === weight);
}
