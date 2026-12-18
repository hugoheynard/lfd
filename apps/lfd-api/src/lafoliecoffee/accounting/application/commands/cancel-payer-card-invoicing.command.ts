/** Annule le changement programmé de la facture des paiements par carte d'un payeur. */
export class CancelPayerCardInvoicingCommand {
  constructor(
    readonly legalEntityId: string,
    readonly payerCompanyId: string,
    readonly staffId: string,
  ) {}
}
