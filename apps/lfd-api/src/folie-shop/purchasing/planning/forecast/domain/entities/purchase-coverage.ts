import { InvalidCoverageError } from "../errors/forecast-errors.js";

const WEEKS_MAX = 52;

export interface PurchaseCoverageSnapshot {
  readonly categoryId: string;
  readonly weeks: number;
  /** `null` : en vigueur. */
  readonly withdrawnAt: Date | null;
}

/**
 * **La couverture voulue d'une catégorie** (`plan-stock.md`, § 10.3) : combien
 * de semaines de ventes une commande doit couvrir après son arrivée. Sans
 * elle, aucune quantité ne se propose : il n'y a pas de valeur d'office.
 * Retirée, elle reste écrite.
 */
export class PurchaseCoverage {
  private constructor(private state: PurchaseCoverageSnapshot) {}

  /** @throws {InvalidCoverageError} */
  static set(categoryId: string, weeks: number): PurchaseCoverage {
    return new PurchaseCoverage({ categoryId, weeks: checked(weeks), withdrawnAt: null });
  }

  static rehydrate(snapshot: PurchaseCoverageSnapshot): PurchaseCoverage {
    return new PurchaseCoverage({ ...snapshot, weeks: checked(snapshot.weeks) });
  }

  /** @returns `false` si c'est déjà celle en vigueur. */
  change(weeks: number): boolean {
    const next = checked(weeks);
    if (this.state.withdrawnAt === null && this.state.weeks === next) {
      return false;
    }
    this.state = { ...this.state, weeks: next, withdrawnAt: null };
    return true;
  }

  /** @returns `false` si elle l'était déjà. */
  withdraw(at: Date): boolean {
    if (this.state.withdrawnAt !== null) {
      return false;
    }
    this.state = { ...this.state, withdrawnAt: at };
    return true;
  }

  toPersistence(): PurchaseCoverageSnapshot {
    return this.state;
  }
}

function checked(weeks: number): number {
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > WEEKS_MAX) {
    throw new InvalidCoverageError(WEEKS_MAX);
  }
  return weeks;
}
