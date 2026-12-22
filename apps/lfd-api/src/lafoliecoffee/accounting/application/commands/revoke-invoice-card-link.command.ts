/**
 * **Révoquer le lien d'une facture** (§ 5.3) : sa page rend 404. La facture
 * reste à payer ; « Rouvrir » lui donne un lien neuf.
 */
export class RevokeInvoiceCardLinkCommand {
  constructor(
    readonly invoiceId: string,
    /** Le motif, gardé sur le lien. */
    readonly reason: string,
    readonly staffUserId: string,
  ) {}
}
