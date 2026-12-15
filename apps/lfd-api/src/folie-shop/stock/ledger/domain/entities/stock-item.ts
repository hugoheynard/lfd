import { StockUnitMismatchError } from "../errors/ledger-errors.js";
import type { StockUnit } from "../stock-item-ref.js";

/** L'article à plat. */
export interface StockItemSnapshot {
  readonly itemRef: string;
  readonly unit: StockUnit;
  readonly createdAt: Date;
}

/**
 * **Un article du stock** : sa clé opaque et son unité (`plan-stock.md`,
 * § 2). L'unité est posée à la première entrée et ne change plus : toutes
 * les quantités du registre et des soldes s'y comptent, et en changer
 * réinterpréterait le passé.
 */
export class StockItem {
  private constructor(private readonly snapshot: StockItemSnapshot) {}

  /** La première entrée d'un article. */
  static register(itemRef: string, unit: StockUnit, at: Date): StockItem {
    return new StockItem({ itemRef, unit, createdAt: at });
  }

  static rehydrate(snapshot: StockItemSnapshot): StockItem {
    return new StockItem(snapshot);
  }

  get itemRef(): string {
    return this.snapshot.itemRef;
  }

  get unit(): StockUnit {
    return this.snapshot.unit;
  }

  /** @throws {StockUnitMismatchError} l'entrée se compte dans une autre unité. */
  assertUnit(unit: StockUnit): void {
    if (unit !== this.snapshot.unit) {
      throw new StockUnitMismatchError(this.snapshot.itemRef, this.snapshot.unit, unit);
    }
  }

  toPersistence(): StockItemSnapshot {
    return this.snapshot;
  }
}
