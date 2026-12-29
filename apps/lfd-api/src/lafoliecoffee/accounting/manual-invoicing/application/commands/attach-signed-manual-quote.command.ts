/** Joint au devis l'exemplaire signé par le client, ou remplace le précédent. */
export class AttachSignedManualQuoteCommand {
  constructor(
    readonly quoteId: string,
    readonly fileName: string,
    readonly bytes: Buffer,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
