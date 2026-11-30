import type { AdminOrderSort } from '@lfd/contracts';
import type { FoldTableSort } from 'fold-ng';

type Dir = FoldTableSort['dir'];

interface SortableColumn {
  /** Le sens à l'ouverture : les dates sur la plus récente, le client sur A → Z. */
  readonly first: Dir;
  readonly asc: AdminOrderSort;
  readonly desc: AdminOrderSort;
}

/** Les colonnes qui se trient, et l'ordre du serveur que nomme chacun de leurs sens. */
const SORTABLE: Readonly<Record<string, SortableColumn>> = {
  placedAt: { first: 'desc', asc: 'placed_asc', desc: 'placed_desc' },
  fulfillmentDay: { first: 'desc', asc: 'fulfillment_asc', desc: 'fulfillment_desc' },
  customer: { first: 'asc', asc: 'customer_asc', desc: 'customer_desc' },
};

/** L'en-tête et le sens que nomme chaque ordre du serveur — exhaustif. */
const HEADER_OF: Readonly<Record<AdminOrderSort, FoldTableSort>> = {
  placed_desc: { key: 'placedAt', dir: 'desc' },
  placed_asc: { key: 'placedAt', dir: 'asc' },
  fulfillment_desc: { key: 'fulfillmentDay', dir: 'desc' },
  fulfillment_asc: { key: 'fulfillmentDay', dir: 'asc' },
  customer_asc: { key: 'customer', dir: 'asc' },
  customer_desc: { key: 'customer', dir: 'desc' },
};

export function isSortableColumn(key: string): boolean {
  return Object.hasOwn(SORTABLE, key);
}

/** L'ordre de la liste → l'en-tête marqué ; `null` vaut le défaut, « Passée le » décroissant. */
export function tableSortOf(sort: AdminOrderSort | null): FoldTableSort {
  return HEADER_OF[sort ?? 'placed_desc'];
}

/** Un en-tête cliqué : le même s'inverse, un autre s'ouvre dans son sens naturel. */
export function nextSort(current: FoldTableSort | null, key: string): AdminOrderSort {
  const column = SORTABLE[key];
  if (column === undefined) {
    return 'placed_desc';
  }
  const flipped: Dir = current?.dir === 'asc' ? 'desc' : 'asc';
  const dir = current?.key === key ? flipped : column.first;
  return column[dir];
}
