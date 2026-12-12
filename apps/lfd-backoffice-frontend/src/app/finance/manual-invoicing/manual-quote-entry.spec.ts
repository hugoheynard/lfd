import { describe, expect, it } from 'vitest';

import type { IssueManualInvoicePayload } from '@lfd/backoffice-contracts';

import { calculationOf } from './manual-invoice-draft';
import { quoteFieldsOf, quotePayloadOf, thousandthsField } from './manual-quote-entry';

/** Un brouillon gardé revient dans les champs, et repart à l'identique. */

describe('la saisie du devis libre', () => {
  it('écrit les millièmes comme on les tape', () => {
    expect(thousandthsField(1_000)).toBe('1');
    expect(thousandthsField(1_250)).toBe('1,25');
    expect(thousandthsField(500)).toBe('0,5');
  });

  it('ôte l’échéance et pose la validité', () => {
    const issue: IssueManualInvoicePayload = {
      legalEntityId: 'le1',
      activityId: 'act',
      buyer: { kind: 'company', companyId: 'c1' },
      deliveredOn: '2026-12-20',
      payment: { choice: 'transfer', dueOn: '2027-01-20' },
      entries: [],
    };
    expect(quotePayloadOf(issue, '2027-01-11')).toMatchObject({
      payment: { choice: 'transfer' },
      validUntil: '2027-01-11',
    });
    expect(quotePayloadOf(issue, '')).not.toHaveProperty('validUntil');
  });

  it('remet un brouillon dans les champs, et le calcul le relit à l’identique', () => {
    const entries = [
      {
        kind: 'group' as const,
        heading: 'Buffet',
        lines: [
          {
            label: 'Coffret',
            quantityThousandths: 1_250,
            unitCode: 'KGM' as const,
            unitPriceMillicents: 1_234_567,
            vatRate: 5.5,
            discount: { kind: 'amount' as const, value: 10_000 },
          },
        ],
        discount: { kind: 'percent' as const, basisPoints: 750 },
      },
    ];
    const fields = quoteFieldsOf({
      legalEntityId: 'le1',
      activityId: 'act',
      buyer: { kind: 'one_off_existing', oneOffBuyerId: 'ob1' },
      deliveredOn: '2026-12-20',
      payment: { choice: 'transfer' },
      validUntil: '2027-01-11',
      entries,
      deliveryCents: 1_250,
      fees: [{ label: 'Location', amountCents: 4_000 }],
    });
    expect(fields.buyer).toMatchObject({ mode: 'one_off_existing', oneOffBuyerId: 'ob1' });
    const back = calculationOf({
      activityId: fields.activityId,
      entries: fields.entries,
      documentDiscount: fields.documentDiscount,
      delivery: fields.delivery,
      fees: fields.fees,
      offered: false,
    });
    expect(back).toMatchObject({
      ok: true,
      value: { entries, deliveryCents: 1_250, fees: [{ label: 'Location', amountCents: 4_000 }] },
    });
  });
});
