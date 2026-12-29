import { describe, expect, it } from 'vitest';

import { ledgerChoiceOptions, narrowingActivityOf } from './ledger-choice';

describe('le choix comptable', () => {
  it('propose chaque activité une fois, entre « À ranger » et « Hors circuits »', () => {
    const activity = (id: string, name: string) => ({ id, name, accounts: [] });
    const options = ledgerChoiceOptions([
      activity('unclassified', 'À ranger'),
      activity('btob-sales-pf', 'BTOB - ventes PF'),
      activity('outside-ledger', 'Hors circuits'),
    ]);
    expect(options.map(({ value }) => value)).toEqual([
      'unclassified',
      'btob-sales-pf',
      'outside-ledger',
    ]);
  });

  it('ne borne les taux et les articles que pour une vraie activité', () => {
    expect(narrowingActivityOf('unclassified')).toBeNull();
    expect(narrowingActivityOf('outside-ledger')).toBeNull();
    expect(narrowingActivityOf('btob-sales-pf')).toBe('btob-sales-pf');
  });
});
