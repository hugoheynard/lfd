import type { FolieShopArticleLabelView } from '@lfd/backoffice-contracts';

/** « T-shirt Folie, M, Noir » ; le SKU se montre à côté, jamais à sa place. */
export function articleName(article: FolieShopArticleLabelView | null | undefined): string {
  if (article === null || article === undefined) {
    return 'Inconnu du catalogue';
  }
  return [article.productName.fr, article.sizeCode, article.colourName?.fr]
    .filter((part) => part !== null && part !== undefined && part !== '')
    .join(', ');
}

/** « FS-K7M3QT-M-03, T-shirt Folie, M » : de quoi chercher par l'un ou par l'autre. */
export function namedSku(
  sku: string,
  article: FolieShopArticleLabelView | null | undefined,
): string {
  return article === null || article === undefined ? sku : `${sku}, ${articleName(article)}`;
}

/** « FS-K7M3QT-M-03 » : le préfixe de l'application, puis le reste. */
const SKU = /^FS-\S+$/u;

/**
 * La référence telle que le catalogue l'écrit, en majuscules ; `null` si ce
 * code n'en est pas une (un code-barres de fabricant, une adresse).
 */
export function skuFrom(code: string): string | null {
  const sku = code.trim().toUpperCase();
  return SKU.test(sku) ? sku : null;
}
