import type { FolieShopStockWithBinsView } from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

import { namedSku } from './article-name';

/** Le plus qu'une quantité se tape : un code-barres scanné dans le champ le dépasse. */
export const STOCK_PIECES_MAX = 1_000_000;

/** « 3 disponibles », « 1 disponible », « aucune disponible ». */
export function availableLabel(pieces: number): string {
  if (pieces === 0) {
    return 'aucune disponible';
  }
  return `${String(pieces)} ${pieces > 1 ? 'disponibles' : 'disponible'}`;
}

/**
 * Les articles d'un emplacement dont il reste des pièces à prendre, par
 * référence. Un kit virtuel n'en est pas : ses composants se prennent, pas lui.
 *
 * @param kept des articles déjà choisis : ils restent proposés, même épuisés.
 */
export function skuOptions(
  stock: readonly FolieShopStockWithBinsView[],
  kept: readonly Pick<FolieShopStockWithBinsView, 'sku' | 'article'>[] = [],
): readonly FoldSelectOption<string>[] {
  const pieces = stock.filter(({ computed }) => !computed);
  const held = new Set(pieces.map(({ sku }) => sku));
  const chosen = new Set(kept.map(({ sku }) => sku));
  const gone = kept
    .filter(({ sku }) => !held.has(sku))
    .map(({ sku, article }) => ({ sku, article, available: 0 }));
  return [...pieces, ...gone]
    .filter(({ sku, available }) => available > 0 || chosen.has(sku))
    .map(({ sku, article, available }) => ({
      value: sku,
      label: `${namedSku(sku, article)} — ${availableLabel(available)}`,
    }))
    .sort((a, b) => a.value.localeCompare(b.value, 'fr'));
}

/** Un nombre entier de pièces, zéro compris. */
export function isPieceCount(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value >= 0 && value <= STOCK_PIECES_MAX;
}
