import { describe, expect, it } from 'vitest';

import { expectedDayLabel, isLate, sourceLabel } from './incoming-stock';

describe('l’à venir', () => {
  it('est en retard le lendemain du jour attendu, pas le jour même', () => {
    expect(isLate('2026-03-01', '2026-03-01')).toBe(false);
    expect(isLate('2026-03-01', '2026-03-02')).toBe(true);
  });

  it('écrit le jour sans le décaler', () => {
    expect(expectedDayLabel('2026-03-01')).toBe('1 mars 2026');
  });

  it('nomme d’où viennent les pièces', () => {
    expect(sourceLabel({ kind: 'shipment', id: 's', reference: 'CT-1' })).toBe('Conteneur CT-1');
    expect(sourceLabel({ kind: 'transfer', id: 't', reference: 'TR-2' })).toBe('Transfert TR-2');
    expect(sourceLabel({ kind: 'order', id: 'o', reference: 'CF-3' })).toContain('CF-3');
  });
});
