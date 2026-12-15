import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type {
  MovableGestureLine,
  MovableGestureOrder,
} from "../../../orders/supplement/domain/ports/movable-gesture-orders.reader.js";
import type { SaidGesture } from "./delivered-review-gestures.js";

/**
 * **Ce que des compléments « geste commercial » rendent au bon de leur
 * origine** (`plan-geste-sur-le-bon.md`, § 4.2) — pur. Leurs articles
 * redeviennent livrés, leurs gestes gardent leur forme et leur valeur, et se
 * réappliquent au prix de la commande.
 */

const OTHER_REASON = "other";

/** Les articles rendus au livré, chacun une fois. */
export function broughtBackOf(
  orders: readonly MovableGestureOrder[],
): readonly DepartingQuantity[] {
  const quantities = new Map<string, number>();
  for (const { sku, quantity } of orders.flatMap((order) => order.lines)) {
    quantities.set(sku, (quantities.get(sku) ?? 0) + quantity);
  }
  return [...quantities].map(([sku, quantity]) => ({ sku, quantity }));
}

/**
 * Les gestes d'un complément, tels que la saisie les dirait. Le texte d'un
 * motif « Autre » n'est pas gardé par la ligne de commande : le geste dit d'où
 * il vient plutôt que d'en inventer un.
 */
export function recopiedGesturesOf(order: MovableGestureOrder): readonly SaidGesture[] {
  return order.lines.flatMap((line) =>
    line.gesture === null ? [] : [recopiedOf(order.orderNumber, line, line.gesture)],
  );
}

function recopiedOf(
  orderNumber: string,
  { sku, quantity }: MovableGestureLine,
  { mode, value, reasonCode }: NonNullable<MovableGestureLine["gesture"]>,
): SaidGesture {
  return {
    sku,
    quantity,
    mode,
    value,
    reasonCode,
    reasonNote: reasonCode === OTHER_REASON ? `Repris de ${orderNumber}` : "",
  };
}
