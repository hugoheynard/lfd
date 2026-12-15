/**
 * Qui porte ce numéro parmi les factures non annulées d'un fournisseur, sans
 * égard à la casse (`plan-stock.md`, § 4.7). Le geste le demande pour refuser
 * lisiblement ; la base tient l'unicité pour deux saisies simultanées.
 */
export abstract class InvoiceNumberHolders {
  /** L'identifiant de la facture, ou `null`. */
  abstract holderOf(supplierId: string, number: string): Promise<string | null>;
}
