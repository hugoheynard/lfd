/** L'émetteur des factures d'une entité, pour sa fiche Finance. */
export class GetInvoiceIssuerQuery {
  constructor(readonly legalEntityId: string) {}
}
