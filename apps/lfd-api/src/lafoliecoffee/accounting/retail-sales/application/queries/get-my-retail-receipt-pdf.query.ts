/** Le reçu d'une commande, demandé par le client qui l'a passée. */
export class GetMyRetailReceiptPdfQuery {
  constructor(
    readonly actorUserId: string,
    readonly orderId: string,
  ) {}
}
