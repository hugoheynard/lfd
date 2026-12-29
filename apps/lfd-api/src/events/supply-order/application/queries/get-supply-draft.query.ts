/** Ce qui préremplit la commande de l'atelier, depuis un bon. */
export class GetSupplyDraftQuery {
  constructor(
    readonly eventId: string,
    readonly purchaseOrderId: string,
  ) {}
}
