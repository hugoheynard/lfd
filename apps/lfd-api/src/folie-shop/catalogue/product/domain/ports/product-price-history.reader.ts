import type { PriceChange } from "../services/lowest-price.js";

/**
 * L'historique des prix de **toutes** les déclinaisons d'un produit, en une
 * lecture : la vue d'administration en tire, par déclinaison, le prix le plus
 * bas des 30 jours (§ 5.10). Distinct de `VariantPriceHistoryReader`, qui
 * sert l'historique d'une seule déclinaison à l'écran (ISP).
 */
export abstract class ProductPriceHistoryReader {
  /** Les changements de prix des déclinaisons du produit, dans n'importe quel ordre ; vide s'il n'en a aucun. */
  abstract ofProduct(productId: string): Promise<readonly PriceChange[]>;
}
