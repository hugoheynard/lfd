import type { LocalizedText } from "../shared/domain/localized-text.js";
import type { VariantClassificationReader } from "./variant-classification.reader.js";

/** Ce qui nomme un SKU à l'écran : son produit, sa taille, sa couleur. */
export interface ArticleLabel {
  readonly productId: string;
  readonly productName: LocalizedText;
  /** `null` : le produit n'a pas d'axe taille. */
  readonly sizeCode: string | null;
  /** `null` : le produit n'a pas d'axe couleur. */
  readonly colourName: LocalizedText | null;
}

/** Une ligne, et le nom de son article ; `null` : le catalogue ne connaît pas ce SKU. */
export type Labelled<T> = T & { readonly article: ArticleLabel | null };

/** Une vue dont les listes `K` portent le nom de chaque article. */
export type WithLabelled<V, K extends keyof V> = Omit<V, K> & {
  readonly [P in K]: V[P] extends readonly (infer Line)[] ? readonly Labelled<Line>[] : never;
};

/** Pose son nom à côté du SKU d'une ligne. */
export type Labeller = <T extends { readonly sku: string }>(line: T) => Labelled<T>;

/**
 * **Nomme les articles d'une lecture** du stock ou des achats, en une requête
 * quel que soit le nombre de lignes. Le nom est celui du catalogue au moment
 * de la lecture : ni le stock ni les achats ne le gardent.
 */
export async function articleLabeller(
  catalogue: VariantClassificationReader,
  lines: readonly { readonly sku: string }[],
): Promise<Labeller> {
  const known = await catalogue.classificationsOf([...new Set(lines.map(({ sku }) => sku))]);
  return (line) => {
    const article = known.get(line.sku);
    return {
      ...line,
      article:
        article === undefined
          ? null
          : {
              productId: article.productId,
              productName: article.productName,
              sizeCode: article.sizeCode,
              colourName: article.colourName,
            },
    };
  };
}
