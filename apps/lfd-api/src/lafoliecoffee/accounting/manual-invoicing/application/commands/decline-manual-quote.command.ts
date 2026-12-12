/** Le client a refusé le devis ; `reason` : ce qu'il a répondu. */
export class DeclineManualQuoteCommand {
  constructor(
    readonly quoteId: string,
    readonly reason: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
