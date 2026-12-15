import type { StockValue } from "../entities/stock-value.js";

/**
 * Le port d'écriture de la valeur des articles (`plan-stock.md`, § 9.2).
 *
 * `lockMany` est le verrou de toute écriture au stock : il prend la ligne de
 * valeur de chaque article **dans l'ordre reçu** (l'ordre des SKU), sous
 * `FOR UPDATE`, la créant vide si l'article n'en a pas. Deux écritures sur le
 * même article s'y rangent l'une derrière l'autre, et deux écritures croisées
 * ne s'interbloquent pas.
 */
export abstract class StockValues {
  /** À appeler dans une unité de travail : le verrou tient jusqu'à sa fin. */
  abstract lockMany(itemRefs: readonly string[]): Promise<ReadonlyMap<string, StockValue>>;

  abstract save(values: readonly StockValue[]): Promise<void>;
}
