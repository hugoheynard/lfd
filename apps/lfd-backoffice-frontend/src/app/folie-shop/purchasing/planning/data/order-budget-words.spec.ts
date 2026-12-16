import { describe, expect, it } from 'vitest';

import { ORDER_BUDGET } from '../__tests__/planning-fixture';
import { seenOf, verdictLabel } from './order-budget-words';

const EXPONENTS = new Map([['JPY', 0]]);

describe('seenOf', () => {
  it('ne reprend que ce qui demande un accord, aux montants montrés', () => {
    expect(seenOf(ORDER_BUDGET)).toEqual({
      seen: [
        {
          categoryId: 'cat_mugs',
          budgetCents: 100_000,
          overrunCents: 12_345,
          countedCents: 112_345,
          uncounted: [],
        },
        {
          categoryId: 'cat_caps',
          budgetCents: 50_000,
          overrunCents: null,
          countedCents: 0,
          uncounted: [{ currencyCode: 'JPY', amountMinor: 12_000 }],
        },
      ],
    });
  });
});

describe('verdictLabel', () => {
  it('chiffre le dépassement, ou dit ce qui manque pour le dire', () => {
    const labels = ORDER_BUDGET.categories.map((line) => verdictLabel(line, EXPONENTS));
    expect(labels[0]).toContain('123,45');
    expect(labels[1]).toBe('On ne sait pas : il manque le taux pour 12 000 JPY');
    expect(labels[2]).toBe('Dans le budget');
  });
});
