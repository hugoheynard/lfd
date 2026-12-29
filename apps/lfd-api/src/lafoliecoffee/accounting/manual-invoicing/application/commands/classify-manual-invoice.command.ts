/** Changer l'activité d'une facture libre et de ses avoirs, ou les tenir hors circuits. */
export class ClassifyManualInvoiceCommand {
  constructor(
    readonly invoiceId: string,
    readonly activityId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
