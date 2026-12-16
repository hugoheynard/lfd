import type { OrderLineSale } from "../entities/order-line-sale.js";

/** Le port d'écriture des lignes parties (`plan-stock.md`, § 7.3, § 7.4). */
export abstract class OrderLineSaleRepository {
  abstract load(orderLineRef: string): Promise<OrderLineSale | null>;

  /**
   * La ligne, **verrouillée** jusqu'à la fin de l'unité de travail : deux
   * retours de la même ligne se rangent l'un derrière l'autre. À prendre APRÈS
   * la valeur de ses articles.
   */
  abstract hold(orderLineRef: string): Promise<OrderLineSale | null>;

  /** @returns `false` si elle était déjà partie : rien n'est écrit. Attend une vente en cours de la même ligne. */
  abstract add(sale: OrderLineSale): Promise<boolean>;

  /** Écrit ce qui en est revenu. */
  abstract save(sale: OrderLineSale): Promise<void>;
}
