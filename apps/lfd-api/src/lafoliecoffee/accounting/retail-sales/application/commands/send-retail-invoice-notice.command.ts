/** « Envoyer » la facture d'une vente à un particulier. */
export class SendRetailInvoiceNoticeCommand {
  constructor(
    readonly orderId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
