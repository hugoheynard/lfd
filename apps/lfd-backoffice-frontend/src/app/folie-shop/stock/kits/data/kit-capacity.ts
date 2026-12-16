import type {
  FolieShopKitOperation,
  FolieShopKitRecipeView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';

import { articleName } from '../../data/article-name';

type Stock = readonly FolieShopStockWithBinsView[];

/**
 * Les pièces d'un article qu'on peut prendre à une adresse : celles qui y sont,
 * sans dépasser ce qui n'est pas promis dans l'entrepôt. Les pièces déjà dans
 * le carton d'un transfert ne s'y voient pas : le serveur, lui, les refuse.
 */
export function freeAt(stock: Stock, sku: string, binId: string): number {
  const row = stock.find((candidate) => candidate.sku === sku);
  const held = row?.bins.find((bin) => bin.binId === binId)?.quantity ?? 0;
  return Math.max(Math.min(held, row?.available ?? 0), 0);
}

/** Combien de kits ce geste peut faire, ou défaire, à cette adresse. */
export function kitsPossible(
  operation: FolieShopKitOperation,
  recipe: FolieShopKitRecipeView,
  stock: Stock,
  binId: string,
): number {
  return operation === 'disassemble'
    ? freeAt(stock, recipe.kitSku, binId)
    : kitsFrom(recipe, (sku) => freeAt(stock, sku, binId));
}

/** Combien l'entrepôt entier en permettrait, si ses composants étaient à la même adresse. */
export function kitsInWarehouse(recipe: FolieShopKitRecipeView, stock: Stock): number {
  return kitsFrom(recipe, (sku) => stock.find((row) => row.sku === sku)?.available ?? 0);
}

function kitsFrom(
  { components }: FolieShopKitRecipeView,
  piecesOf: (sku: string) => number,
): number {
  return components.length === 0
    ? 0
    : Math.min(...components.map(({ sku, quantity }) => Math.floor(piecesOf(sku) / quantity)));
}

/** Un composant face au nombre de kits demandé. */
export interface ComponentRow {
  readonly sku: string;
  readonly name: string;
  readonly perKit: number;
  readonly needed: number;
  readonly free: number;
  readonly missing: number;
}

export function componentRows(
  recipe: FolieShopKitRecipeView,
  stock: Stock,
  binId: string,
  kits: number,
): readonly ComponentRow[] {
  return recipe.components.map(({ sku, article, quantity }) => {
    const needed = quantity * kits;
    const free = freeAt(stock, sku, binId);
    const missing = Math.max(needed - free, 0);
    return { sku, name: articleName(article), perKit: quantity, needed, free, missing };
  });
}
