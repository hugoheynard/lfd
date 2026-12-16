import type { FolieShopIncomingStockView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { QUOTA } from '../__tests__/online-fixture';
import { arrivalLabel, boughtFor, overpromiseLabel, placesLeft } from './preorder-words';

describe('les mots de la précommande', () => {
  it('dit ce qui reste à vendre, et ce qui arrive', () => {
    expect(placesLeft(QUOTA)).toBe(38);
    expect(arrivalLabel(QUOTA)).toBe('80, dès le 1er mars 2020');
    expect(arrivalLabel({ ...QUOTA, incoming: 0, expectedOn: null })).toBe('Rien');
  });

  it('un dépassement nomme le geste : baisser suffit, ou des clients attendent pour rien', () => {
    expect(overpromiseLabel(QUOTA)).toBeNull();
    expect(overpromiseLabel({ ...QUOTA, incoming: 30, overpromised: true })).toContain('Baissez');
    const short = overpromiseLabel({ ...QUOTA, incoming: 5, overpromised: true });
    expect(short).toContain('Il manque 7 pièces');
    expect(short).not.toContain('Baissez');
  });

  it('ne compte ni un transfert, ni ce qui arrive ailleurs', () => {
    const coming = (
      locationId: string,
      kind: FolieShopIncomingStockView['source']['kind'],
    ): FolieShopIncomingStockView => ({
      ...{ sku: 'FS-A-M', locationId, pieces: 10, expectedOn: '2020-03-01' },
      source: { kind, id: kind, reference: kind },
    });
    const kept = boughtFor(
      [coming('loc_w', 'shipment'), coming('loc_w', 'transfer'), coming('loc_x', 'order')],
      'loc_w',
    );
    expect(kept.map(({ source }) => source.kind)).toEqual(['shipment']);
  });
});
