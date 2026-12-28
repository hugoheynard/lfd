/** **Émettre le bon d'un fournisseur**, ou sa version suivante. */
export class IssuePurchaseOrderCommand {
  constructor(
    readonly eventId: string,
    readonly orderId: string,
    readonly supplierId: string,
    /** La révision des lignes que l'écran montrait. */
    readonly expectedLinesRevision: number,
    readonly staffUserId: string,
    /** La clé que l'écran a fabriquée pour CETTE émission. */
    readonly intentKey: string,
  ) {}
}
