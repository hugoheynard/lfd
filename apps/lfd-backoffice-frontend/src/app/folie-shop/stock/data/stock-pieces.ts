import type { FolieShopStockWithBinsView } from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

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
 * référence.
 *
 * @param kept des articles déjà choisis : ils restent proposés, même épuisés.
 */
export function skuOptions(
  stock: readonly FolieShopStockWithBinsView[],
  kept: readonly string[] = [],
): readonly FoldSelectOption<string>[] {
  const held = new Set(stock.map(({ sku }) => sku));
  const gone = kept.filter((sku) => !held.has(sku)).map((sku) => ({ sku, available: 0 }));
  return [...stock, ...gone]
    .filter(({ sku, available }) => available > 0 || kept.includes(sku))
    .map(({ sku, available }) => ({ value: sku, label: `${sku} — ${availableLabel(available)}` }))
    .sort((a, b) => a.value.localeCompare(b.value, 'fr'));
}

/** Un nombre entier de pièces, zéro compris. */
export function isPieceCount(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value >= 0 && value <= STOCK_PIECES_MAX;
}
