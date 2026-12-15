import { InvalidItemRefError } from "./errors/ledger-errors.js";

/**
 * Le lot d'un article qui ne se suit pas par lot — toujours, pour la Folie
 * Shop (`plan-stock.md`, § 2). Une valeur par défaut plutôt qu'une colonne
 * nullable garde l'unicité du solde simple ; c'est une valeur écrite.
 */
export const NO_LOT = "NONE";

/** Les unités d'un article ; toutes ses quantités sont des entiers dans la plus petite. */
export const STOCK_UNITS = ["piece", "gram", "millilitre"] as const;
export type StockUnit = (typeof STOCK_UNITS)[number];

/** Le plus grand entier qu'une colonne `INTEGER` tient : une quantité au-delà ferait échouer l'écriture. */
export const STOCK_QUANTITY_MAX = 2_147_483_647;

const ITEM_REF = /^\S+$/u;

/**
 * La **clé opaque** d'un article (`item_ref`) : pour la Folie Shop, le SKU de
 * la déclinaison. Le stock ne la décompose jamais.
 *
 * @throws {InvalidItemRefError} vide, ou avec un espace.
 */
export function itemRef(value: string): string {
  if (!ITEM_REF.test(value)) {
    throw new InvalidItemRefError(value);
  }
  return value;
}
