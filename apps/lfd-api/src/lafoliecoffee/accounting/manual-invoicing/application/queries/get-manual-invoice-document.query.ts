/** Le PDF rangé d'une pièce libre — une facture libre ou un de ses avoirs. */
export class GetManualInvoiceDocumentQuery {
  constructor(readonly invoiceId: string) {}
}
