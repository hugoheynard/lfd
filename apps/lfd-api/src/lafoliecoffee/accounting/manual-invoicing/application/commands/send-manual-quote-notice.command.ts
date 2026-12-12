/** « Envoyer le devis » : l'e-mail d'un devis envoyé, en envoi manuel. */
export class SendManualQuoteNoticeCommand {
  constructor(
    readonly quoteId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
