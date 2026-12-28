/** La facture d'une commande, et la société qui l'a émise. */
export interface PurchaseInvoiceAccess {
  readonly invoiceId: string;
  readonly legalEntityId: string;
}

/**
 * **La facture qu'un lien de billets ouvre** : celle de la commande, si
 * elle est émise. Le contrôle d'accès (le jeton) est à l'appelant.
 */
export abstract class PurchaseInvoiceAccessReader {
  abstract ofPurchase(purchaseId: string): Promise<PurchaseInvoiceAccess | null>;
}
