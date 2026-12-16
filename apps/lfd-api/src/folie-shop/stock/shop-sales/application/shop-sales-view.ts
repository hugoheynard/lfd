import {
  articleLabeller,
  type Labelled,
  type VariantClassificationReader,
} from "../../../catalogue/channels/index.js";
import type { ShopSalesDetail } from "../domain/ports/shop-sales.reader.js";
import type { SoldPieces } from "../domain/services/sold-pieces.js";

/** Une ligne vendue, l'article nommé, et les composants d'un kit virtuel aussi. */
export interface NamedShopSalesLine extends Labelled<SoldPieces> {
  /** Ce qu'un kit virtuel a fait sortir ; vide pour un article ordinaire. */
  readonly components: readonly Labelled<SoldPieces>[];
}

/** Un lot de ventes, chaque article nommé. */
export interface NamedShopSalesDetail extends Omit<ShopSalesDetail, "lines"> {
  readonly lines: readonly NamedShopSalesLine[];
}

/** Nomme des lots de ventes en une lecture du catalogue. */
export async function namedShopSales(
  catalogue: VariantClassificationReader,
  found: readonly ShopSalesDetail[],
): Promise<readonly NamedShopSalesDetail[]> {
  const label = await articleLabeller(
    catalogue,
    found.flatMap(({ lines }) => lines.flatMap((line) => [line, ...line.components])),
  );
  return found.map((detail) => ({
    ...detail,
    lines: detail.lines.map((line) => ({
      ...label(line),
      components: line.components.map(label),
    })),
  }));
}
