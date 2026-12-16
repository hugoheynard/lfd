import type { MonthlyInvoiceView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { commitmentLabel, issuedFactsByNumber } from './issued-invoice-facts';

/** Les dates ne sont comparées qu'entre elles. */
const CLOSES_AT = '2026-09-30T22:00:00.000Z';
const INVOICE: MonthlyInvoiceView = {
  invoiceId: 'inv1',
  number: 'FA-LFD-2026-000001',
  payerCompanyId: 'c1',
  payerName: 'Boulangerie du Port',
  issuedOn: '2026-09-30',
  dueOn: '2026-10-15',
  totalCents: 10_550,
  orderCount: 2,
  mandateReference: null,
  unbillableOrders: [],
};

const factsOf = (over: Partial<MonthlyInvoiceView> = {}) =>
  issuedFactsByNumber([{ ...INVOICE, ...over }], CLOSES_AT).get(INVOICE.number);

describe('issuedFactsByNumber', () => {
  it('dit l’échéance, et se tait sur ce qui est normal', () => {
    expect(factsOf()).toEqual({
      due: '15 oct. 2026',
      late: null,
      commitment: null,
      unbillable: null,
    });
  });

  it('dit « émise en retard » quand le jour d’émission dépasse la période', () => {
    expect(factsOf({ issuedOn: '2026-10-02' })?.late).toBe('Émise en retard, le 2 oct. 2026');
  });

  it('nomme l’engagement et les bons laissés dehors', () => {
    const facts = factsOf({
      budgetCommitment: { number: '1300012345', serviceCode: 'SRV-01' },
      unbillableOrders: ['CMD-9'],
    });
    expect(facts?.commitment).toBe('n° 1300012345 · service SRV-01');
    expect(facts?.unbillable).toContain('CMD-9');
  });
});

describe('commitmentLabel', () => {
  it('dit le numéro et le code, l’un sans l’autre, ou rien', () => {
    expect(commitmentLabel(undefined)).toBeNull();
    expect(commitmentLabel({ number: '', serviceCode: 'SRV' })).toBe('service SRV');
    expect(commitmentLabel({ number: 'N1', serviceCode: '' })).toBe('n° N1');
    expect(commitmentLabel(undefined, 'N2')).toBe('n° N2');
  });
});
