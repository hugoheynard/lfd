import { StockGestureLock } from "../../../shared/domain/ports/stock-gesture-lock.js";
import {
  OrderLineSale,
  type OrderLineSaleSnapshot,
} from "../../domain/entities/order-line-sale.js";
import { OrderLineSaleRepository } from "../../domain/ports/order-line-sale.repository.js";

/** Les lignes parties en mémoire, avec la MÊME règle que la clé primaire : une ligne ne part qu'une fois. */
export class InMemoryOrderLineSales extends OrderLineSaleRepository {
  readonly rows = new Map<string, OrderLineSaleSnapshot>();
  /** Joué avant l'insertion : une autre vente de la même ligne qui passe entre la lecture et l'écriture. */
  beforeAdd: (() => void) | null = null;

  load(orderLineRef: string): Promise<OrderLineSale | null> {
    const row = this.rows.get(orderLineRef);
    return Promise.resolve(row === undefined ? null : OrderLineSale.rehydrate(row));
  }

  hold(orderLineRef: string): Promise<OrderLineSale | null> {
    return this.load(orderLineRef);
  }

  add(sale: OrderLineSale): Promise<boolean> {
    this.beforeAdd?.();
    if (this.rows.has(sale.orderLineRef)) {
      return Promise.resolve(false);
    }
    this.rows.set(sale.orderLineRef, sale.toPersistence());
    return Promise.resolve(true);
  }

  save(sale: OrderLineSale): Promise<void> {
    this.rows.set(sale.orderLineRef, sale.toPersistence());
    return Promise.resolve();
  }
}

export class SilentGestureLock extends StockGestureLock {
  readonly held: string[] = [];

  hold(gesture: string): Promise<void> {
    this.held.push(gesture);
    return Promise.resolve();
  }
}
