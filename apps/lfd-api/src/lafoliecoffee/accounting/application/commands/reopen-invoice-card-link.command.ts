/** **Rouvrir le lien d'une facture** (§ 5.3) : un lien neuf, s'il n'en a pas de vivant. */
export class ReopenInvoiceCardLinkCommand {
  constructor(
    readonly invoiceId: string,
    readonly staffUserId: string,
  ) {}
}
