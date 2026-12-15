import type {
  FolieShopAllocationProposalLineView,
  FolieShopStockLocationView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

import { availableLabel } from '../../data/stock-pieces';

/** Une boutique en ligne et l'entrepôt qui range ses pièces. */
export interface WebStock {
  readonly online: FolieShopStockLocationView;
  readonly warehouse: FolieShopStockLocationView;
}

/** Les couples entrepôt et boutique en ligne en service. */
export function webStocks(locations: readonly FolieShopStockLocationView[]): readonly WebStock[] {
  return locations.flatMap((online) => {
    const warehouse =
      online.kind === 'online' ? locations.find(({ id }) => id === online.hostedInId) : undefined;
    return warehouse === undefined ? [] : [{ online, warehouse }];
  });
}

/** Un article et son disponible de chaque côté. */
export interface TwoSides {
  readonly sku: string;
  readonly warehouse: number;
  readonly web: number;
}

export function twoSides(
  warehouse: readonly FolieShopStockWithBinsView[],
  web: readonly FolieShopStockWithBinsView[],
): readonly TwoSides[] {
  const skus = [...new Set([...warehouse, ...web].map(({ sku }) => sku))];
  const availableIn = (stock: readonly FolieShopStockWithBinsView[], sku: string): number =>
    stock.find((row) => row.sku === sku)?.available ?? 0;
  return skus
    .sort((a, b) => a.localeCompare(b, 'fr'))
    .map((sku) => ({ sku, warehouse: availableIn(warehouse, sku), web: availableIn(web, sku) }));
}

/** « FS-A-M — entrepôt : 12 disponibles, web : 3 disponibles ». */
export function sideOptions(sides: readonly TwoSides[]): readonly FoldSelectOption<string>[] {
  return sides.map(({ sku, warehouse, web }) => ({
    value: sku,
    label: `${sku} — entrepôt : ${availableLabel(warehouse)}, web : ${availableLabel(web)}`,
  }));
}

/** Des pièces demandées d'un article. */
export interface AskedLine {
  readonly sku: string;
  readonly quantity: number;
}

/** Un article à une adresse du côté d'où partent les pièces, et ce qu'on y prend. */
export interface TakeRow {
  readonly key: string;
  readonly sku: string;
  readonly binId: string;
  readonly binCode: string;
  readonly held: number;
  readonly proposed: number;
}

/** Toutes les adresses qui tiennent l'article, celles que le serveur propose remplies. */
export function takeRows(
  proposal: readonly FolieShopAllocationProposalLineView[],
  source: readonly FolieShopStockWithBinsView[],
): readonly TakeRow[] {
  return proposal.flatMap(({ sku, bins }) => {
    const held = source.find((row) => row.sku === sku)?.bins ?? [];
    // Une adresse proposée que la lecture d'avant ne connaissait pas reste proposée.
    const late = bins.filter(({ binId }) => !held.some((bin) => bin.binId === binId));
    return [...held, ...late].map(({ binId, binCode, quantity }) => ({
      key: `${binId}/${sku}`,
      sku,
      binId,
      binCode,
      held: quantity,
      proposed: bins.find((bin) => bin.binId === binId)?.quantity ?? 0,
    }));
  });
}
