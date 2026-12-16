import { describe, expect, it } from 'vitest';

import { AT_ONLINE, AT_WAREHOUSE, LOCATIONS, WAREHOUSE } from '../../__tests__/stock-fixture';
import { sideOptions, takeRows, twoSides, webStocks } from './allocation-rows';

describe('le stock du web', () => {
  it('ne propose que les entrepôts qui hébergent une boutique en ligne', () => {
    expect(webStocks(LOCATIONS).map(({ warehouse }) => warehouse.id)).toEqual(['loc_w']);
    expect(webStocks([WAREHOUSE])).toEqual([]);
  });

  it('met les deux disponibles en regard, zéro compris', () => {
    const sides = twoSides([AT_WAREHOUSE, { ...AT_WAREHOUSE, sku: 'FS-A' }], [AT_ONLINE]);
    expect(sides).toEqual([
      { sku: 'FS-A', warehouse: 11, web: 0 },
      { sku: 'FS-K7M3QT-M-03', warehouse: 11, web: 7 },
    ]);
    expect(sideOptions(sides)[0]?.label).toBe(
      'FS-A — entrepôt : 11 disponibles, web : aucune disponible',
    );
  });

  it('montre toutes les adresses de l’article, la proposition remplie', () => {
    const proposal = {
      sku: AT_WAREHOUSE.sku,
      quantity: 2,
      available: 11,
      bins: [
        { binId: 'bin_a', binCode: 'A-03-2', quantity: 2 },
        { binId: 'bin_new', binCode: 'B-01', quantity: 1 },
      ],
    };
    const rows = takeRows([proposal], [AT_WAREHOUSE]);
    expect(rows.map(({ binCode, proposed }) => [binCode, proposed])).toEqual([
      ['A-03-2', 2],
      ['GENERAL', 0],
      ['B-01', 1],
    ]);
  });
});
