import { itemRef } from "../../../ledger/domain/stock-item-ref.js";
import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { DoubtOutsideWarehouseError, DoubtSettledError } from "../errors/doubt-errors.js";

/** Le doute à plat. */
export interface StockDoubtSnapshot {
  readonly id: string;
  readonly locationId: string;
  readonly sku: string;
  /** L'étagère du dernier signalement. */
  readonly binId: string;
  readonly raisedAt: Date;
  readonly lastRaisedAt: Date;
  readonly settledAt: Date | null;
  readonly settledByCountId: string | null;
}

/**
 * **Un doute sur un solde** (`plan-stock.md`, § 10.4) : on attendait des
 * pièces sur une étagère, et elle était vide. Il n'écrit aucun mouvement : il
 * met l'article en tête de l'inventaire tournant, et l'inventaire qui l'aura
 * cherché partout, après le dernier signalement, le lève.
 *
 * Un article n'en a qu'un d'ouvert par entrepôt ; un second signalement le
 * rafraîchit.
 */
export class StockDoubt {
  private constructor(private state: StockDoubtSnapshot) {}

  /** @throws {DoubtOutsideWarehouseError | StockBinNotFoundError} */
  static raise(input: {
    readonly id: string;
    readonly location: StockLocation;
    readonly sku: string;
    readonly binId: string;
    readonly at: Date;
  }): StockDoubt {
    const { id, location, sku, binId, at } = input;
    assertShelf(location, binId);
    return new StockDoubt({
      ...{ id, binId, locationId: location.id, sku: itemRef(sku) },
      ...{ raisedAt: at, lastRaisedAt: at, settledAt: null, settledByCountId: null },
    });
  }

  static rehydrate(snapshot: StockDoubtSnapshot): StockDoubt {
    return new StockDoubt(snapshot);
  }

  get id(): string {
    return this.state.id;
  }
  get sku(): string {
    return this.state.sku;
  }
  get binId(): string {
    return this.state.binId;
  }
  get raisedAt(): Date {
    return this.state.raisedAt;
  }
  /** Un comptage plus ancien ne le lève pas. */
  get lastRaisedAt(): Date {
    return this.state.lastRaisedAt;
  }

  /**
   * Encore une étagère vide pour cet article. Deux signalements simultanés
   * s'écrivent dans un ordre quelconque : le dernier instant ne recule pas.
   *
   * @throws {DoubtSettledError}
   */
  repeat(location: StockLocation, binId: string, at: Date): void {
    this.assertOpen();
    assertShelf(location, binId);
    const last = this.state.lastRaisedAt;
    this.state = { ...this.state, binId, lastRaisedAt: at > last ? at : last };
  }

  /** @throws {DoubtSettledError} */
  settle(countId: string, at: Date): void {
    this.assertOpen();
    this.state = { ...this.state, settledAt: at, settledByCountId: countId };
  }

  toPersistence(): StockDoubtSnapshot {
    return this.state;
  }

  private assertOpen(): void {
    if (this.state.settledAt !== null) {
      throw new DoubtSettledError(this.sku);
    }
  }
}

function assertShelf(location: StockLocation, binId: string): void {
  if (location.kind !== "warehouse") {
    throw new DoubtOutsideWarehouseError(location.name);
  }
  location.assertHolds(binId, null);
}
