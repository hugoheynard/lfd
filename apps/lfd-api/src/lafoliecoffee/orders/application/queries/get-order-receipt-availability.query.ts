/** Le reçu de cette commande se télécharge-t-il, pour ce client ? */
export class GetOrderReceiptAvailabilityQuery {
  constructor(
    readonly actorUserId: string,
    readonly orderId: string,
  ) {}
}
