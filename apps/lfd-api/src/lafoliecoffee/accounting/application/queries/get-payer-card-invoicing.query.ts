/** La facture des paiements par carte d'un compte sous une entité (§ 3.6). */
export class GetPayerCardInvoicingQuery {
  constructor(
    readonly legalEntityId: string,
    readonly companyId: string,
  ) {}
}
