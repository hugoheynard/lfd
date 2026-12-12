/**
 * « Envoyer la facture » : faire partir l'e-mail retenu d'une facture libre
 * émise en envoi manuel. `intentKey` : la clé que l'écran a fabriquée pour ce
 * clic — un double clic ne demande l'envoi qu'une fois.
 */
export class SendManualInvoiceNoticeCommand {
  constructor(
    readonly invoiceId: string,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}
