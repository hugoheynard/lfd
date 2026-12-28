import type { Purchase } from "../purchase.js";

/** **Les commandes, en écriture** (`plan-e4.md`, § 5.3), dans la transaction de l'appelant. */
export abstract class PurchaseRepository {
  /**
   * Enregistre une commande neuve.
   *
   * @returns `false` : la sélection a déjà sa commande (`purchase_one_per_selection`) ;
   *   rien n'est écrit.
   */
  abstract add(purchase: Purchase): Promise<boolean>;

  /**
   * Relit une commande en la VERROUILLANT (`FOR UPDATE`) jusqu'à la fin de la
   * transaction, après l'événement et avant la sélection (`plan-e5.md`, § 6.0).
   */
  abstract loadForUpdate(purchaseId: string): Promise<Purchase | null>;

  abstract save(purchase: Purchase): Promise<void>;
}
