import { describe, expect, it } from 'vitest';

import { paymentBadgeOf } from './closure-invoices-wording';

describe('paymentBadgeOf', () => {
  it('nomme la carte bancaire, jamais un prélèvement sans mandat', () => {
    expect(paymentBadgeOf({ means: 'card', mandateReference: null })).toEqual({
      label: 'Carte bancaire',
      variant: 'info',
    });
  });

  it('garde le prélèvement sans mandat en alerte', () => {
    expect(paymentBadgeOf({ means: 'sepa_debit', mandateReference: null })?.variant).toBe('alert');
  });
});
