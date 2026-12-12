/**
 * « Facturer ce devis » : émet la facture libre à ses montants. Rend
 * l'identifiant de la facture ; un double clic n'en émet qu'une.
 */
export class InvoiceManualQuoteCommand {
  constructor(
    readonly quoteId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
