/** « Réessayer » une vente non enregistrée. */
export class RetryRetailSaleCommand {
  constructor(
    readonly orderId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
