import { describe, expect, it } from 'vitest';

import { replacementSharesOf, shareLabelOf } from './replacement-shares';

describe('la part offerte d’un remplaçant', () => {
  it('réunit la ligne payée et la ligne offerte du même article', () => {
    const shares = replacementSharesOf([
      { sku: 'JUS', quantity: 1 },
      { sku: 'JUS', quantity: 2, gift: true },
      { sku: 'PAIN', quantity: 4 },
    ]);
    expect([...shares]).toEqual([['JUS', { paid: 1, offered: 2 }]]);
  });

  it('un remplaçant tout offert ne compte rien de payé', () => {
    expect(replacementSharesOf([{ sku: 'JUS', quantity: 2, gift: true }]).get('JUS')).toEqual({
      paid: 0,
      offered: 2,
    });
  });

  it('se dit « 1 payé, 2 offerts »', () => {
    expect(shareLabelOf({ paid: 1, offered: 2 })).toBe('1 payé, 2 offerts');
    expect(shareLabelOf({ paid: 3, offered: 1 })).toBe('3 payés, 1 offert');
    expect(shareLabelOf({ paid: 0, offered: 2 })).toBe('2 offerts');
  });
});
