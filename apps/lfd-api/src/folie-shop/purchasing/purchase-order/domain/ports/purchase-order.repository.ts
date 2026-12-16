import type { PurchaseOrder } from "../entities/purchase-order.js";

/**
 * Le port d'**écriture** de la commande : il rend l'agrégat, lignes comprises, et le reprend en entier.
 *
 * 🔴 **L'ordre des verrous des achats**, écrit ici et nulle part ailleurs. Un
 * geste en saute, il n'en inverse jamais, et il prend plusieurs lignes d'un même
 * rang par identifiant croissant :
 *
 * 1. le verrou de la proposition d'achat, ou la ligne de la facture, du retour ou
 *    de la réception que le geste termine ;
 * 2. les **commandes** qui existent déjà ;
 * 3. le **conteneur** ;
 * 4. les **saisons** ;
 * 5. le **fournisseur** ;
 * 6. les compteurs de numéros, puis les verrous du stock.
 *
 * Passer une commande ou la changer de saison part de la commande, qui nomme sa
 * saison et son fournisseur : elle se verrouille donc la première. Un brouillon
 * qui naît n'a pas de ligne à prendre : il commence à la saison.
 */
export abstract class PurchaseOrderRepository {
  /** Verrouille la commande jusqu'à la fin du geste. */
  abstract load(id: string): Promise<PurchaseOrder | null>;

  /**
   * Les lignes ne s'écrivent que pour un brouillon : une commande passée les
   * a figées, et la base refuse leur réécriture.
   *
   * @throws {PurchaseOrderChangedError} une autre saisie a ajouté une ligne au même rang.
   */
  abstract save(order: PurchaseOrder): Promise<void>;
}
