import type { KitOrder } from "../entities/kit-order.js";

/** Le port d'**écriture** des assemblages : un document s'ajoute, il ne se reprend pas. */
export abstract class KitOrderRepository {
  abstract add(order: KitOrder): Promise<void>;
}
