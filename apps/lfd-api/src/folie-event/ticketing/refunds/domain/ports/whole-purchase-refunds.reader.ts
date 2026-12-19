/**
 * **« Cette commande est-elle remboursée en entier ? »** (`plan-e5.md`,
 * § 6.1) — une décision de portée `whole_purchase` existe pour elle. Lu dans
 * la transaction de l'appelant, par `isCancelled` : une commande dont on a
 * remboursé un billet sur trois n'est pas annulée.
 */
export abstract class WholePurchaseRefunds {
  abstract isWholePurchaseRefunded(purchaseId: string): Promise<boolean>;
}
