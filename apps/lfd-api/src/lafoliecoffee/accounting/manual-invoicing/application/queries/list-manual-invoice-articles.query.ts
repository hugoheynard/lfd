/** Les articles de la facture libre ; `includeArchived` : les archivés aussi. */
export class ListManualInvoiceArticlesQuery {
  constructor(readonly includeArchived: boolean) {}
}
