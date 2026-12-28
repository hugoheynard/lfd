/** Le papier d'un bon, tiré de ce qui a été figé. */
export class GetPurchaseOrderPdfQuery {
  constructor(
    readonly eventId: string,
    readonly purchaseOrderId: string,
  ) {}
}
