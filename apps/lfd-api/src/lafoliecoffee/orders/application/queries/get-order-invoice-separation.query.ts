/** Ce que la fiche d'une commande montre de sa facture : à part ou habituelle. */
export class GetOrderInvoiceSeparationQuery {
  constructor(readonly orderId: string) {}
}
