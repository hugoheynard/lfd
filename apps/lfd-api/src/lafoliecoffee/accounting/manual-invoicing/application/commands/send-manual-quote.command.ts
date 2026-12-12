/**
 * Envoyer un devis : il ne se modifie plus. Son e-mail suit le réglage de la
 * société (automatique, ou « Envoyer le devis » ensuite).
 */
export class SendManualQuoteCommand {
  constructor(
    readonly quoteId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
