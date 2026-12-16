import type {
  FolieShopArticleLabelView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { namedSku } from '../../data/article-name';
import type { BinChoice } from '../../data/stock-places';

/** Des pièces d'un article à porter d'une adresse à l'autre. */
export interface BinMoveLine {
  readonly sku: string;
  readonly from: BinChoice;
  readonly to: BinChoice;
  readonly quantity: number;
  readonly article?: FolieShopArticleLabelView | null | undefined;
}

export function moveKey({ sku, from, to }: Omit<BinMoveLine, 'quantity'>): string {
  return `${from.id}/${to.id}/${sku}`;
}

/** Ce qu'il reste d'un article à une adresse, une fois ôté ce qui est déjà dans la liste. */
export function leftAt(
  stock: readonly FolieShopStockWithBinsView[],
  lines: readonly BinMoveLine[],
  sku: string,
  binId: string,
): number {
  const held =
    stock.find((row) => row.sku === sku)?.bins.find((bin) => bin.binId === binId)?.quantity ?? 0;
  const listed = lines
    .filter((line) => line.sku === sku && line.from.id === binId)
    .reduce((sum, line) => sum + line.quantity, 0);
  return held - listed;
}

/** La liste avec ces pièces en plus ; un même trajet n'a qu'une ligne. */
export function withMove(
  lines: readonly BinMoveLine[],
  added: BinMoveLine,
): readonly BinMoveLine[] {
  const key = moveKey(added);
  return lines.some((line) => moveKey(line) === key)
    ? lines.map((line) =>
        moveKey(line) === key ? { ...line, quantity: line.quantity + added.quantity } : line,
      )
    : [...lines, added];
}

/** Les articles qui restent à une adresse, par référence. */
export function moveOptions(
  stock: readonly FolieShopStockWithBinsView[],
  lines: readonly BinMoveLine[],
  binId: string | null,
): readonly FoldSelectOption<string>[] {
  if (binId === null) {
    return [];
  }
  return stock
    .map(({ sku, article }) => ({ sku, article, left: leftAt(stock, lines, sku, binId) }))
    .filter(({ left }) => left > 0)
    .map(({ sku, article, left }) => ({
      value: sku,
      label: `${namedSku(sku, article)} — ${piecesLabel(left)}`,
    }))
    .sort((a, b) => a.value.localeCompare(b.value, 'fr'));
}
