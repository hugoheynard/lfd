import { minQuantities, type MinQuantities } from "../domain/value-objects/min-quantities.js";
import { orderMultiples, type OrderMultiples } from "../domain/value-objects/order-multiples.js";

/** Les deux colonnes de `product_variant` qui portent la quantité minimale. */
export interface MinQuantityColumns {
  readonly proMinQuantity: number | null;
  readonly publicMinQuantity: number | null;
}

/** Les colonnes → la paire, revalidée (une ligne relue n'est pas passée par le contrat). */
export function minQuantitiesOf(row: MinQuantityColumns): MinQuantities {
  return minQuantities({ pro: row.proMinQuantity, public: row.publicMinQuantity });
}

/** La paire → les colonnes. */
export function minQuantityColumns(pair: MinQuantities): MinQuantityColumns {
  return { proMinQuantity: pair.pro, publicMinQuantity: pair.public };
}

/** Les deux colonnes de `product_variant` qui portent le multiple de commande. */
export interface OrderMultipleColumns {
  readonly proOrderMultiple: number | null;
  readonly publicOrderMultiple: number | null;
}

/** Les colonnes → la paire de multiples, revalidée. */
export function orderMultiplesOf(row: OrderMultipleColumns): OrderMultiples {
  return orderMultiples({ pro: row.proOrderMultiple, public: row.publicOrderMultiple });
}

/** La paire de multiples → les colonnes. */
export function orderMultipleColumns(pair: OrderMultiples): OrderMultipleColumns {
  return { proOrderMultiple: pair.pro, publicOrderMultiple: pair.public };
}
