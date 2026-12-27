import { describe, expect, it } from 'vitest';

import {
  separateInvoicePayloadOf,
  separateOrderMention,
  type SeparateInvoiceContext,
} from '../separate-invoice';

const ACCOUNT: SeparateInvoiceContext = {
  settlement: 'account',
  payerIsInHouse: false,
  onPeriodQuote: false,
};

describe('la facture à part', () => {
  it('part avec la passation seulement cochée', () => {
    expect(separateInvoicePayloadOf(ACCOUNT, true)).toEqual({ separateInvoice: true });
    expect(separateInvoicePayloadOf(ACCOUNT, false)).toEqual({});
  });

  it('ne part ni hors du compte, ni pour un de nos restaurants, ni sur devis de période', () => {
    expect(separateInvoicePayloadOf({ ...ACCOUNT, settlement: 'link' }, true)).toEqual({});
    expect(separateInvoicePayloadOf({ ...ACCOUNT, payerIsInHouse: true }, true)).toEqual({});
    expect(separateInvoicePayloadOf({ ...ACCOUNT, onPeriodQuote: true }, true)).toEqual({});
  });

  it('se nomme par sa commande sur une ligne de facture', () => {
    expect(separateOrderMention({ orderId: 'o1', orderNumber: 'CMD-12' })).toBe('À part : CMD-12');
    expect(separateOrderMention(undefined)).toBeNull();
  });
});
