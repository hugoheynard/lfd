/** Le PDF rangé d'une pièce, depuis la comptabilité du back-office. */
export class GetIssuedInvoiceDocumentQuery {
  constructor(readonly invoiceId: string) {}
}
