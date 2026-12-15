import type { PurchaseOrder } from "../entities/purchase-order.js";

/** Le port d'**écriture** de la commande : il rend l'agrégat, lignes comprises, et le reprend en entier. */
export abstract class PurchaseOrderRepository {
  abstract load(id: string): Promise<PurchaseOrder | null>;

  /**
   * Les lignes ne s'écrivent que pour un brouillon : une commande passée les
   * a figées, et la base refuse leur réécriture.
   *
   * @throws {PurchaseOrderChangedError} une autre saisie a ajouté une ligne au même rang.
   */
  abstract save(order: PurchaseOrder): Promise<void>;
}
