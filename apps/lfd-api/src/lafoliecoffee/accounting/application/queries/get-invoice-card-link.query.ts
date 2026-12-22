/** Le lien de paiement d'une facture à payer par carte, pour sa fiche staff (§ 5.3). */
export class GetInvoiceCardLinkQuery {
  constructor(readonly invoiceId: string) {}
}
