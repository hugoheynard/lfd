/** L'aperçu d'un livré corrigé, avant de le proposer (`plan-pointage-avant-facture.md`, § 33). */
export class PreviewDeliveredCorrectionQuery {
  constructor(
    readonly orderId: string,
    /** Ce qui est vraiment parti, chaque article de la commande une fois. */
    readonly departing: readonly { readonly sku: string; readonly quantity: number }[],
  ) {}
}
