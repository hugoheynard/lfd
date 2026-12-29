/**
 * « Facturer ce devis » : émet la facture libre à ses montants. Rend
 * l'identifiant de la facture ; un double clic n'en émet qu'une.
 * `activityId` : le choix comptable fait au moment de facturer ; `null`, celui du
 * devis.
 */
export class InvoiceManualQuoteCommand {
  constructor(
    readonly quoteId: string,
    readonly activityId: string | null,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
