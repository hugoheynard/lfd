/** « Enregistrer la vente passée » : une commande d'avant la date de départ, une par geste. */
export class RecordPastRetailSaleCommand {
  constructor(
    readonly orderId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
