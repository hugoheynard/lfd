/**
 * Qui porte ce numéro parmi les brouillons et les factures validées d'un
 * fournisseur : annulée ou contre-passée, une facture rend le sien. Sans
 * égard à la casse (`plan-stock.md`, § 4.7). Le geste le demande pour refuser
 * lisiblement ; la base tient l'unicité pour deux saisies simultanées.
 */
export abstract class InvoiceNumberHolders {
  /** L'identifiant de la facture, ou `null`. */
  abstract holderOf(supplierId: string, number: string): Promise<string | null>;
}
