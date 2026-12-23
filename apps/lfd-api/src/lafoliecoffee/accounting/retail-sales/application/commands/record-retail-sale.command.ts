/** Enregistre la vente de la commande si elle en appelle une, ou suit ses remboursements. */
export class RecordRetailSaleCommand {
  constructor(readonly orderId: string) {}
}
