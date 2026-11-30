import { describe, expect, it } from 'vitest';

import { isSortableColumn, nextSort, tableSortOf } from './orders-table-sort';

describe('le tri des en-têtes de la liste des commandes', () => {
  it("sans ordre dans l'adresse, « Passée le » décroissant est marqué", () => {
    expect(tableSortOf(null)).toEqual({ key: 'placedAt', dir: 'desc' });
    expect(tableSortOf('customer_desc')).toEqual({ key: 'customer', dir: 'desc' });
  });

  it("un autre en-tête s'ouvre dans son sens : le client de A à Z, les dates sur la plus récente", () => {
    const current = tableSortOf(null);
    expect(nextSort(current, 'customer')).toBe('customer_asc');
    expect(nextSort(current, 'fulfillmentDay')).toBe('fulfillment_desc');
  });

  it("le même en-tête s'inverse", () => {
    expect(nextSort(tableSortOf(null), 'placedAt')).toBe('placed_asc');
    expect(nextSort(tableSortOf('customer_asc'), 'customer')).toBe('customer_desc');
  });

  it('seules les dates et le client se trient', () => {
    expect(['placedAt', 'fulfillmentDay', 'customer'].every(isSortableColumn)).toBe(true);
    expect(isSortableColumn('totalCents')).toBe(false);
  });
});
