/** Une facture libre à prélever (ou écartée) a été réglée autrement — chèque, espèces… */
export class SettleInvoiceOtherwiseCommand {
  constructor(
    readonly invoiceId: string,
    readonly note: string,
    readonly staffUserId: string,
  ) {}
}
