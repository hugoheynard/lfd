/**
 * **Les billets d'une commande que l'acheteur demande à se faire rembourser**
 * (`plan-e5.md`, § 12.5) : les demandes en attente, lues par l'aperçu. Le mur
 * est dans la requête : la société de la commande.
 */
export abstract class PurchaseRefundWishes {
  abstract pendingTicketIds(
    purchaseId: string,
    legalEntityId: string,
  ): Promise<ReadonlySet<string>>;
}
