/** Un changement de prix tel que l'écran le lit, du plus récent au plus ancien. */
export interface PriceChangeView {
  readonly at: string;
  readonly fromCents: number | null;
  readonly toCents: number;
}

/**
 * Le port de lecture de l'historique des prix d'une déclinaison (§ 5.10),
 * distinct du produit : l'écran du produit ne le charge pas, il se demande
 * déclinaison par déclinaison.
 */
export abstract class VariantPriceHistoryReader {
  /**
   * L'historique d'une déclinaison non supprimée d'un produit non supprimé,
   * ou `null` si la paire ne désigne rien.
   */
  abstract historyOf(
    productId: string,
    variantId: string,
  ): Promise<readonly PriceChangeView[] | null>;
}
