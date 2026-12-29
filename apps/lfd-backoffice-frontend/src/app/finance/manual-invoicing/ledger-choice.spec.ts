import { describe, expect, it } from 'vitest';

import { ledgerSideOf, narrowingActivityOf, salesActivityOptions } from './ledger-choice';

describe('le choix comptable', () => {
  it('ne liste que les activités de vente', () => {
    const activity = (id: string, name: string) => ({ id, name, accounts: [] });
    const options = salesActivityOptions([
      activity('unclassified', 'À ranger'),
      activity('btob-sales-pf', 'BTOB - ventes PF'),
      activity('outside-ledger', 'Hors circuits'),
    ]);
    expect(options).toEqual([{ value: 'btob-sales-pf', label: 'BTOB - ventes PF' }]);
  });

  it('ne borne les taux et les articles que pour une vraie activité', () => {
    expect(narrowingActivityOf('unclassified')).toBeNull();
    expect(narrowingActivityOf('outside-ledger')).toBeNull();
    expect(narrowingActivityOf('btob-sales-pf')).toBe('btob-sales-pf');
    expect(ledgerSideOf('btob-sales-pf')).toBe('export');
  });
});
