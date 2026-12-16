import { describe, expect, it } from 'vitest';

import { earlierCycleSentence } from './earlier-cycle-wording';

describe('earlierCycleSentence', () => {
  it('nomme la période de la facture reprise', () => {
    expect(
      earlierCycleSentence({
        invoicePeriodLabels: ['du 1er au 30 novembre 2030'],
        uninvoicedOrderCount: 0,
      }),
    ).toBe('Facture du 1er au 30 novembre 2030');
  });

  it('dit les commandes prélevées sans facture', () => {
    expect(earlierCycleSentence({ invoicePeriodLabels: [], uninvoicedOrderCount: 1 })).toBe(
      '1 commande d’un cycle passé, sans facture',
    );
    expect(earlierCycleSentence({ invoicePeriodLabels: [], uninvoicedOrderCount: 3 })).toBe(
      '3 commandes d’un cycle passé, sans facture',
    );
  });

  it('se tait sur une ligne du cycle, ou une API d’avant le champ', () => {
    expect(earlierCycleSentence(null)).toBeNull();
    expect(earlierCycleSentence(undefined)).toBeNull();
  });
});
