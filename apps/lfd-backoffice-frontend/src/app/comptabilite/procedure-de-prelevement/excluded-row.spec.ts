import { describe, expect, it } from 'vitest';

import { excludedRows } from './excluded-row';

describe('ce qu’un lot a écarté', () => {
  it('montre une facture libre à côté des bons, avec le même motif en clair', () => {
    const rows = excludedRows(
      [
        {
          orderId: 'o1',
          orderNumber: 'CMD-7',
          companyName: 'Café du Quai',
          placedAt: '2026-10-03T08:00:00.000Z',
          amountCents: 1_000,
          reason: 'no_mandate',
        },
      ],
      [
        {
          invoiceId: 'inv_1',
          invoiceNumber: 'FA-1',
          companyName: 'Hôtel des Cimes',
          issuedAt: '2026-10-12T08:00:00.000Z',
          amountCents: 19_800,
          reason: 'no_mandate',
        },
      ],
    );

    expect(rows.map(({ kind, number }) => [kind, number])).toEqual([
      ['order', 'CMD-7'],
      ['invoice', 'FA-1'],
    ]);
    expect(rows[1]?.reason).toBe(rows[0]?.reason);
  });

  it('tient sans la liste des factures, absente d’une réponse d’avant', () => {
    expect(excludedRows([], undefined)).toEqual([]);
  });
});
