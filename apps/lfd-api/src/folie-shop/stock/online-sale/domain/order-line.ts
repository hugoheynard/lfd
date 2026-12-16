import type { StockReservationHolder } from "../../reservation/domain/entities/stock-reservation.js";

/** Le type de détenteur d'une réservation de ligne de commande : une valeur écrite. */
export const ORDER_LINE_HOLDER_TYPE = "order_line";

/** La source des mouvements `sale` au registre : la ligne de commande, en `sourceId`. Une valeur écrite. */
export const ORDER_LINE_SOURCE_TYPE = "order_line";

export function orderLineHolder(orderLineRef: string): StockReservationHolder {
  return { type: ORDER_LINE_HOLDER_TYPE, id: orderLineRef };
}

/** Le nom du verrou qui range deux promesses de la même ligne. */
export function orderLineGesture(orderLineRef: string): string {
  return `order_line:${orderLineRef}`;
}
