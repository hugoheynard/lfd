import type {
  FolieShopStockWithBinsView,
  FolieShopVariantWithoutStockView,
} from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

import { namedSku } from '../../data/article-name';
import { isPieceCount } from '../../data/stock-pieces';

type Stock = readonly FolieShopStockWithBinsView[];
type WithoutStock = readonly FolieShopVariantWithoutStockView[];

function byLabel(options: ReadonlyMap<string, string>): readonly FoldSelectOption<string>[] {
  return [...options]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
}

/**
 * Les articles à qui poser un seuil : ceux qui ont des pièces, et ceux qui n'en
 * ont plus. Pas un kit virtuel : son seuil se pose sur ses composants.
 */
export function articleChoices(
  stock: Stock,
  without: WithoutStock,
): readonly FoldSelectOption<string>[] {
  return byLabel(
    new Map([
      ...without.map(({ sku, productName }) => [sku, `${sku}, ${productName.fr}`] as const),
      ...stock
        .filter(({ computed }) => !computed)
        .map(({ sku, article }) => [sku, namedSku(sku, article)] as const),
    ]),
  );
}

/** Leurs produits. Le catalogue n'est pas lu : il demande un autre droit. */
export function productChoices(
  stock: Stock,
  without: WithoutStock,
): readonly FoldSelectOption<string>[] {
  const named = stock.flatMap(({ article, computed }) =>
    computed || article === null || article === undefined
      ? []
      : [[article.productId, article.productName.fr] as const],
  );
  return byLabel(
    new Map([
      ...without.map(({ productId, productName }) => [productId, productName.fr] as const),
      ...named,
    ]),
  );
}

/** Ce qui cloche entre les deux nombres ; `null` : rien, ou rien de saisi encore. */
export function levelsProblem(minimum: number | null, target: number | null): string | null {
  if (minimum === null || target === null) {
    return null;
  }
  if (!isPieceCount(minimum) || !isPieceCount(target)) {
    return 'Des nombres entiers de pièces, comme 5 ou 12.';
  }
  return minimum > target ? 'La cible est au moins égale au minimum.' : null;
}
