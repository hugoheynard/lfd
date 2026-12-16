import { itemRef } from "../../../ledger/domain/stock-item-ref.js";
import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { StockLocationNotActiveError } from "../../../location/domain/errors/location-errors.js";
import { NotAPointOfSaleError } from "../errors/replenishment-errors.js";
import { ReplenishmentLevels } from "./replenishment-levels.js";

/** Le seuil à plat. */
export interface ReplenishmentRuleSnapshot {
  readonly locationId: string;
  readonly sku: string;
  readonly minimum: number;
  readonly target: number;
  /** `null` : en vigueur. */
  readonly withdrawnAt: Date | null;
}

interface LevelsInput {
  readonly minimum: number;
  readonly target: number;
}

/** Un seuil ne se pose que là où l'on vend, sur un emplacement en service. */
export function assertPointOfSale(location: StockLocation): void {
  if (location.kind !== "shop" && location.kind !== "online") {
    throw new NotAPointOfSaleError(location.name);
  }
  if (location.status !== "active") {
    throw new StockLocationNotActiveError(location.name);
  }
}

/**
 * **Le seuil de réassort** d'un article à un point de vente (`plan-stock.md`,
 * § 10.1). Retiré, il reste écrit et ne propose plus rien ; le reposer le
 * remet en vigueur.
 */
export class ReplenishmentRule {
  private constructor(
    readonly locationId: string,
    readonly sku: string,
    private levels: ReplenishmentLevels,
    private withdrawnAt: Date | null,
  ) {}

  /** @throws {NotAPointOfSaleError | StockLocationNotActiveError | InvalidReplenishmentLevelsError} */
  static set(location: StockLocation, sku: string, levels: LevelsInput): ReplenishmentRule {
    assertPointOfSale(location);
    const checked = ReplenishmentLevels.of(itemRef(sku), levels);
    return new ReplenishmentRule(location.id, sku, checked, null);
  }

  static rehydrate(row: ReplenishmentRuleSnapshot): ReplenishmentRule {
    const levels = ReplenishmentLevels.of(row.sku, row);
    return new ReplenishmentRule(row.locationId, row.sku, levels, row.withdrawnAt);
  }

  /** @returns `false` si ces seuils sont déjà en vigueur. */
  change(location: StockLocation, levels: LevelsInput): boolean {
    assertPointOfSale(location);
    const next = ReplenishmentLevels.of(this.sku, levels);
    if (this.withdrawnAt === null && this.levels.equals(next)) {
      return false;
    }
    this.levels = next;
    this.withdrawnAt = null;
    return true;
  }

  /** @returns `false` s'il l'était déjà. */
  withdraw(at: Date): boolean {
    if (this.withdrawnAt !== null) {
      return false;
    }
    this.withdrawnAt = at;
    return true;
  }

  toPersistence(): ReplenishmentRuleSnapshot {
    const { locationId, sku, withdrawnAt } = this;
    const { minimum, target } = this.levels;
    return { locationId, sku, minimum, target, withdrawnAt };
  }
}
