export class CancelPurchaseOrderCommand {
  constructor(
    readonly eventId: string,
    readonly purchaseOrderId: string,
    readonly staffUserId: string,
  ) {}
}
