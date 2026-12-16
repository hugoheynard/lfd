import { compareCodes } from "../../../ledger/domain/services/stock-posting.js";
import { InvalidStockQuantityError } from "../../../ledger/domain/errors/ledger-errors.js";
import {
  MoreReturnedThanSoldError,
  NotSoldWithOrderLineError,
} from "../errors/online-sale-errors.js";

export interface SoldItem {
  readonly sku: string;
  readonly quantity: number;
  /** Rentrées par un retour client ; une pièce perdue en route n'y est pas. */
  readonly returned: number;
}

export interface OrderLineSaleSnapshot {
  readonly orderLineRef: string;
  /** L'emplacement qui l'a servie. */
  readonly locationId: string;
  readonly soldAt: Date;
  readonly items: readonly SoldItem[];
}

/** Des pièces d'un article. */
export interface ItemPieces {
  readonly sku: string;
  readonly quantity: number;
}

/**
 * **Une ligne de commande partie** (`plan-stock.md`, § 7.3, § 7.4) : ce qu'elle
 * a fait sortir, article par article, et ce qui en est revenu. Elle ne part
 * qu'une fois, et il n'en revient jamais plus. Ce qu'elle valait est au
 * registre, pas ici.
 */
export class OrderLineSale {
  private constructor(private state: OrderLineSaleSnapshot) {}

  /** @param pieces ce qui était réservé ; le même article, réservé en deux fois, n'a qu'une entrée. */
  static leave(input: {
    readonly orderLineRef: string;
    readonly locationId: string;
    readonly pieces: readonly ItemPieces[];
    readonly at: Date;
  }): OrderLineSale {
    const bySku = new Map<string, number>();
    for (const { sku, quantity } of input.pieces) {
      bySku.set(sku, (bySku.get(sku) ?? 0) + quantity);
    }
    return new OrderLineSale({
      ...{ orderLineRef: input.orderLineRef, locationId: input.locationId, soldAt: input.at },
      items: [...bySku]
        .sort(([a], [b]) => compareCodes(a, b))
        .map(([sku, quantity]) => ({ sku, quantity, returned: 0 })),
    });
  }

  static rehydrate(snapshot: OrderLineSaleSnapshot): OrderLineSale {
    return new OrderLineSale(snapshot);
  }

  get orderLineRef(): string {
    return this.state.orderLineRef;
  }
  get locationId(): string {
    return this.state.locationId;
  }
  get items(): readonly SoldItem[] {
    return this.state.items;
  }
  /** Dans l'ordre des verrous. */
  get skus(): readonly string[] {
    return this.state.items.map(({ sku }) => sku).sort(compareCodes);
  }

  /** @throws {NotSoldWithOrderLineError} l'article n'est pas parti avec elle. */
  itemOf(sku: string): SoldItem {
    const item = this.state.items.find((candidate) => candidate.sku === sku);
    if (item === undefined) {
      throw new NotSoldWithOrderLineError(this.orderLineRef, sku);
    }
    return item;
  }

  /**
   * Refuse plus de pièces qu'il n'en reste à rendre, sans rien noter : une
   * pièce annoncée et perdue en route compte aussi dans ce qu'on dit.
   *
   * @throws {NotSoldWithOrderLineError | MoreReturnedThanSoldError | InvalidStockQuantityError}
   */
  assertReturnable({ sku, quantity }: ItemPieces): void {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new InvalidStockQuantityError(sku, quantity);
    }
    const item = this.itemOf(sku);
    const left = item.quantity - item.returned;
    if (quantity > left) {
      throw new MoreReturnedThanSoldError(this.orderLineRef, sku, left, quantity);
    }
  }

  /** Note des pièces rentrées. @throws comme {@link assertReturnable}. */
  takeBack(pieces: ItemPieces): void {
    this.assertReturnable(pieces);
    this.state = {
      ...this.state,
      items: this.state.items.map((item) =>
        item.sku === pieces.sku ? { ...item, returned: item.returned + pieces.quantity } : item,
      ),
    };
  }

  toPersistence(): OrderLineSaleSnapshot {
    return this.state;
  }
}
