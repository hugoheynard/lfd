import { OrderStatus } from "../../../platform/database/client/client.js";

/**
 * **Où en est une commande pour un bloc voisin** — la livraison à la porte, un
 * événement. `handed_over` : le retrait recopié par le commerce (`handed_over_at`, posé
 * par `markFulfilled`), ou le statut `fulfilled` — l'un sans l'autre ne se produit pas,
 * mais l'un ou l'autre suffit à dire que ce n'est plus à remettre.
 */
export type OrderLifeState = "open" | "handed_over" | "cancelled";

export function orderLifeStateOf(row: {
  readonly status: OrderStatus;
  readonly handedOverAt: Date | null;
}): OrderLifeState {
  if (row.handedOverAt !== null || row.status === OrderStatus.fulfilled) {
    return "handed_over";
  }
  return row.status === OrderStatus.cancelled ? "cancelled" : "open";
}
