import type { FolieShopLocalizedText } from "./catalogue-text.js";

/** Ce qui nomme un SKU à l'écran, d'après le catalogue au moment de la lecture. */
export interface FolieShopArticleLabelView {
  readonly productId: string;
  readonly productName: FolieShopLocalizedText;
  /** `null` : le produit n'a pas d'axe taille. */
  readonly sizeCode: string | null;
  /** `null` : le produit n'a pas d'axe couleur. */
  readonly colourName: FolieShopLocalizedText | null;
}
