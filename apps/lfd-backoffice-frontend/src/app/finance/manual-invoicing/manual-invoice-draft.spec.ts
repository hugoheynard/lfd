import { describe, expect, it } from 'vitest';

import {
  blankLine,
  calculationOf,
  NO_DISCOUNT,
  thousandthsOf,
  type CalculationDraft,
  type DraftLine,
} from './manual-invoice-draft';
import { blankNewBuyer, issueOf } from './manual-invoice-issue';

/**
 * La traduction lit les chiffres sans flottant et nomme le premier champ à
 * reprendre ; elle ne calcule aucun montant (ce sont ceux de l'aperçu).
 */

function line(over: Partial<DraftLine> = {}): DraftLine {
  return {
    ...blankLine('l1'),
    label: 'Brioche',
    quantity: '2',
    unitPrice: '3,5',
    vatRate: 5.5,
    ...over,
  };
}

function draft(over: Partial<CalculationDraft> = {}): CalculationDraft {
  return {
    activityId: 'act',
    entries: [{ kind: 'line', line: line() }],
    documentDiscount: NO_DISCOUNT,
    delivery: '',
    fees: [],
    offered: false,
    ...over,
  };
}

describe('thousandthsOf', () => {
  it('lit une quantité au millième, virgule ou point', () => {
    expect(thousandthsOf('2')).toBe(2000);
    expect(thousandthsOf('1,25')).toBe(1250);
    expect(thousandthsOf('0.005')).toBe(5);
  });

  it('refuse le vide, le zéro et ce qui est plus fin que le millième', () => {
    expect(thousandthsOf('')).toBeNull();
    expect(thousandthsOf('0')).toBeNull();
    expect(thousandthsOf('1,2345')).toBeNull();
    expect(thousandthsOf('-1')).toBeNull();
  });
});

describe('calculationOf', () => {
  it('traduit une ligne en millièmes et millicentimes, sans remise absente', () => {
    const result = calculationOf(draft());
    expect(result).toEqual({
      ok: true,
      value: {
        activityId: 'act',
        entries: [
          {
            kind: 'line',
            line: {
              label: 'Brioche',
              unitCode: 'H87',
              quantityThousandths: 2000,
              unitPriceMillicents: 350_000,
              vatRate: 5.5,
            },
          },
        ],
      },
    });
  });

  it('range un rabais de ligne en millicentimes, une remise de groupe en centimes', () => {
    const result = calculationOf(
      draft({
        entries: [
          {
            kind: 'group',
            group: {
              key: 'g',
              heading: 'Buffet',
              lines: [line({ discount: { kind: 'amount', value: '0,1' } })],
              discount: { kind: 'amount', value: '1,50' },
            },
          },
        ],
        documentDiscount: { kind: 'percent', value: '5' },
        delivery: '12',
        fees: [{ key: 'f', label: 'Location', amount: '30', vatRate: 'prorata' }],
        offered: true,
      }),
    );
    expect(result.ok && result.value).toMatchObject({
      entries: [
        {
          kind: 'group',
          heading: 'Buffet',
          discount: { kind: 'amount', value: 150 },
          lines: [{ discount: { kind: 'amount', value: 10_000 } }],
        },
      ],
      documentDiscount: { kind: 'percent', basisPoints: 500 },
      deliveryCents: 1200,
      fees: [{ label: 'Location', amountCents: 3000 }],
      offered: true,
    });
  });

  it('nomme la ligne qui fâche', () => {
    expect(
      calculationOf(draft({ entries: [{ kind: 'line', line: line({ quantity: 'x' }) }] })),
    ).toEqual({
      ok: false,
      problem: 'Ligne 1 (« Brioche ») : quantité illisible (trois décimales au plus).',
    });
  });
});

describe('une saisie sans activité', () => {
  it('se calcule, et n’en envoie pas', () => {
    const calculation = calculationOf(draft({ activityId: null }));
    expect(calculation.ok && 'activityId' in calculation.value).toBe(false);
  });

  it('envoie l’article de catalogue et l’origine de son prix', () => {
    const catalogue = { reference: 'VIE-001-1', priceOrigin: 'buyer' } as const;
    const calculation = calculationOf(
      draft({ entries: [{ kind: 'line', line: line({ catalogue }) }] }),
    );
    expect(calculation.ok && calculation.value.entries[0]).toMatchObject({
      line: { catalogue: { source: 'folie_coffee', ...catalogue } },
    });
  });
});

describe('issueOf', () => {
  it('compose la saisie d’émission sans l’option de l’aperçu', () => {
    const result = issueOf({
      legalEntityId: 'le1',
      buyer: {
        mode: 'one_off_new',
        companyId: null,
        oneOffBuyerId: null,
        newBuyer: { ...blankNewBuyer('person'), name: 'Jeanne', address: '1 rue\n73000 Chambéry' },
      },
      payment: { choice: 'offered', dueOn: '' },
      delivery: { deliveredOn: '2026-12-12', deliveredUntil: '', address: '' },
      calculation: calculationOf(draft({ offered: true })),
    });
    expect(result.ok && result.value).toMatchObject({
      legalEntityId: 'le1',
      buyer: {
        kind: 'one_off',
        buyer: {
          kind: 'person',
          name: 'Jeanne',
          addressLines: ['1 rue', '73000 Chambéry'],
          countryCode: 'FR',
          ledgerChoice: 'common',
        },
      },
      payment: { choice: 'offered' },
      deliveredOn: '2026-12-12',
    });
    expect(result.ok && 'offered' in result.value).toBe(false);
  });

  it('ne fait partir l’adresse e-mail d’un nouveau ponctuel que si elle est saisie', () => {
    const base = {
      legalEntityId: 'le1',
      payment: { choice: 'transfer' as const, dueOn: '' },
      delivery: { deliveredOn: '2026-12-12', deliveredUntil: '', address: '' },
      calculation: calculationOf(draft()),
    };
    const person = { ...blankNewBuyer('person'), name: 'Jeanne', address: '1 rue' };
    const buyer = (email: string) => ({
      mode: 'one_off_new' as const,
      companyId: null,
      oneOffBuyerId: null,
      newBuyer: { ...person, email },
    });

    const withEmail = issueOf({ ...base, buyer: buyer(' jeanne@martin.test ') });
    const without = issueOf({ ...base, buyer: buyer('  ') });

    expect(withEmail.ok && withEmail.value.buyer).toMatchObject({
      buyer: { email: 'jeanne@martin.test' },
    });
    expect(
      without.ok && without.value.buyer.kind === 'one_off' && 'email' in without.value.buyer.buyer,
    ).toBe(false);
  });

  it('dit ce qui manque, l’entité d’abord', () => {
    const result = issueOf({
      legalEntityId: null,
      buyer: {
        mode: 'company',
        companyId: null,
        oneOffBuyerId: null,
        newBuyer: blankNewBuyer('business'),
      },
      payment: { choice: 'transfer', dueOn: '' },
      delivery: { deliveredOn: '2026-12-12', deliveredUntil: '', address: '' },
      calculation: calculationOf(draft()),
    });
    expect(result).toEqual({ ok: false, problem: "Choisissez l'entité qui facture." });
  });
});
