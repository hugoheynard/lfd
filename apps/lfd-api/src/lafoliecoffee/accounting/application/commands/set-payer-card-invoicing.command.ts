/**
 * Change la facture des paiements par carte d'un PAYEUR — une par commande
 * ou regroupée par période (`plan-facture-carte-regroupee.md`, § 3.2), avec
 * son motif.
 */
export class SetPayerCardInvoicingCommand {
  constructor(
    readonly legalEntityId: string,
    readonly payerCompanyId: string,
    readonly grouping: string,
    readonly reason: string,
    readonly staffId: string,
  ) {}
}
