import {
  DefaultVariantCannotFollowMinQuantityError,
  MinQuantityOnWeightSaleError,
} from "../errors/min-quantity-errors.js";
import { OrderMultipleOnWeightSaleError } from "../errors/order-multiple-errors.js";
import {
  isEmptyMinQuantities,
  sameMinQuantities,
  type MinQuantities,
} from "../value-objects/min-quantities.js";
import {
  ensureMinimumsOnMultiples,
  isEmptyOrderMultiples,
  sameOrderMultiples,
  type OrderMultiples,
} from "../value-objects/order-multiples.js";
import type { SaleUnit } from "../value-objects/sale-terms.js";

/** Les options du commerce d'une déclinaison, telles que la persistance les range. */
export interface CommerceOptions {
  readonly minQuantities: MinQuantities;
  readonly orderMultiples: OrderMultiples;
  readonly minQuantityFollowsDefault: boolean;
}

/** À qui appartiennent les options : la déclinaison, nommée dans les refus. */
export interface CommerceOptionsOwner {
  readonly isDefault: boolean;
  readonly sku: string;
  readonly saleUnit: SaleUnit;
}

/**
 * **Les options du commerce après un geste** — minimums et multiples en une
 * écriture, pour que la règle qui les lie (un minimum multiple du multiple,
 * `plan-multiple-de-commande.md`, Q3) se juge sur l'état entier, jamais sur
 * deux écritures séparées.
 *
 * `"follow"` suit le défaut pour les DEUX : une seule case (Q1) ; la paire
 * propre dort. `multiples` absent = inchangés — un écran qui ne connaît que les
 * minimums n'efface pas le multiple qu'un autre a posé.
 *
 * @throws {DefaultVariantCannotFollowMinQuantityError} le défaut ne se suit pas.
 * @throws {MinQuantityOnWeightSaleError} un minimum en pièces au poids.
 * @throws {OrderMultipleOnWeightSaleError} un multiple en pièces au poids.
 * @throws {MinQuantityOffOrderMultipleError} un minimum hors du multiple.
 */
export function nextCommerceOptions(
  current: CommerceOptions,
  next: MinQuantities | "follow",
  multiples: OrderMultiples | undefined,
  owner: CommerceOptionsOwner,
): { readonly options: CommerceOptions; readonly changed: boolean } {
  const atWeight = owner.saleUnit === "weight";
  if (next === "follow") {
    if (owner.isDefault) {
      throw new DefaultVariantCannotFollowMinQuantityError(owner.sku);
    }
    if (atWeight) {
      throw new MinQuantityOnWeightSaleError(owner.sku);
    }
    return {
      options: { ...current, minQuantityFollowsDefault: true },
      changed: !current.minQuantityFollowsDefault,
    };
  }
  const orderMultiples = multiples ?? current.orderMultiples;
  if (atWeight && !isEmptyMinQuantities(next)) {
    throw new MinQuantityOnWeightSaleError(owner.sku);
  }
  if (atWeight && !isEmptyOrderMultiples(orderMultiples)) {
    throw new OrderMultipleOnWeightSaleError(owner.sku);
  }
  ensureMinimumsOnMultiples(next, orderMultiples, owner.sku);
  return {
    options: { minQuantities: next, orderMultiples, minQuantityFollowsDefault: false },
    changed:
      current.minQuantityFollowsDefault ||
      !sameMinQuantities(current.minQuantities, next) ||
      !sameOrderMultiples(current.orderMultiples, orderMultiples),
  };
}
