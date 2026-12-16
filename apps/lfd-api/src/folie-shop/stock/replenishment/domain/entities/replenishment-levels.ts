import { STOCK_QUANTITY_MAX } from "../../../ledger/domain/stock-item-ref.js";
import { InvalidReplenishmentLevelsError } from "../errors/replenishment-errors.js";

/** Les pièces qu'un point de vente a, ou qui sont déjà en chemin vers lui. */
export interface ReplenishmentPosition {
  /** Le disponible : le physique, moins les réservations vivantes. */
  readonly available: number;
  /** Expédié, pas encore réceptionné. */
  readonly incoming: number;
  /** Dans un transfert en brouillon ou préparé vers ce point de vente. */
  readonly drafted: number;
}

/**
 * **Un minimum et une cible** (`plan-stock.md`, § 10.1), en pièces entières :
 * `0 ≤ minimum ≤ cible`. Sous le minimum, on remonte à la cible.
 */
export class ReplenishmentLevels {
  private constructor(
    readonly minimum: number,
    readonly target: number,
  ) {}

  /** @throws {InvalidReplenishmentLevelsError} */
  static of(sku: string, levels: { readonly minimum: number; readonly target: number }) {
    const { minimum, target } = levels;
    const whole = Number.isInteger(minimum) && Number.isInteger(target);
    if (!whole || minimum < 0 || minimum > target || target > STOCK_QUANTITY_MAX) {
      throw new InvalidReplenishmentLevelsError(sku);
    }
    return new ReplenishmentLevels(minimum, target);
  }

  equals(other: ReplenishmentLevels): boolean {
    return this.minimum === other.minimum && this.target === other.target;
  }

  /** Ce qu'il manque pour atteindre le minimum, puis la cible ; `null` : rien à remonter. */
  shortfall(position: ReplenishmentPosition): Shortfall | null {
    const held = heldPieces(position);
    return held >= this.minimum
      ? null
      : { toMinimum: this.minimum - held, toTarget: this.target - held };
  }
}

/** `toTarget` compte aussi `toMinimum`. */
export interface Shortfall {
  readonly toMinimum: number;
  readonly toTarget: number;
}

/** Chaque pièce une seule fois : disponible, en route, ou déjà dans un brouillon. */
export function heldPieces({ available, incoming, drafted }: ReplenishmentPosition): number {
  return available + incoming + drafted;
}
