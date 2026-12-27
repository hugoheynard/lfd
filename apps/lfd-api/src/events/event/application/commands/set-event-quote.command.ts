/** **Rattacher un devis** à un événement, ou le détacher (`quoteId` nul). */
export class SetEventQuoteCommand {
  constructor(
    readonly eventId: string,
    readonly quoteId: string | null,
  ) {}
}
