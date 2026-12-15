import { describe, expect, it } from 'vitest';

import { SHIPMENT } from '../__tests__/purchasing-fixture';
import { lateFirst } from './shipment-words';

describe('lateFirst', () => {
  it('met les retards en tête sans toucher au reste de l’ordre', () => {
    const rows = [
      { ...SHIPMENT, id: 'a' },
      { ...SHIPMENT, id: 'b', late: true },
      { ...SHIPMENT, id: 'c' },
      { ...SHIPMENT, id: 'd', late: true },
    ];
    expect(lateFirst(rows).map(({ id }) => id)).toEqual(['b', 'd', 'a', 'c']);
  });
});
