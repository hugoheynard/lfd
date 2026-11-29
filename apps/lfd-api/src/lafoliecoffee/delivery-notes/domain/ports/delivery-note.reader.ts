import type { DeliveryNoteState } from "../entities/delivery-note.js";

/**
 * Port de **lecture** des bons de livraison (plan E5a) — distinct du dépôt,
 * qui prend et rend l'agrégat : imprimer un BL ne le mute pas, et la fiche
 * commande n'a besoin que de cette méthode.
 *
 * Aucun mur ici : l'appelant lit d'abord la commande et applique le sien.
 */
export abstract class DeliveryNoteReader {
  /** Les BL d'une commande, par rang, tous statuts confondus ; vide si elle n'en a pas. */
  abstract listForOrder(orderId: string): Promise<readonly DeliveryNoteState[]>;

  /**
   * Les BL de ces commandes, par commande puis par rang — {@link listForOrder}
   * par lot. Le défaut lit commande par commande ; l'adaptateur Prisma en fait
   * une requête, pour le gardien des versions de l'arrêt du plan.
   */
  async listForOrders(orderIds: readonly string[]): Promise<readonly DeliveryNoteState[]> {
    const notes: DeliveryNoteState[] = [];
    for (const orderId of orderIds) {
      notes.push(...(await this.listForOrder(orderId)));
    }
    return notes;
  }
}
