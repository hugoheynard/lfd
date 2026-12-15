import type {
  AdminOrderAdjustments,
  AdminOrderBillable,
  AdminOriginCorrection,
} from '@lfd/contracts';

import {
  billedTotalRow,
  correctedArticleGestures,
  correctedLineLabels,
  orderHeadAmounts,
} from '../order-corrections';
import { formatCents, formatMillicents } from '../order-format';

function correction(overrides: Partial<AdminOriginCorrection> = {}): AdminOriginCorrection {
  return {
    recordedAt: '2026-12-01T10:00:00.000Z',
    reason: 'Autre — réalité',
    current: true,
    supplementOrderId: null,
    approval: null,
    ...overrides,
  };
}

function origin(corrections: readonly AdminOriginCorrection[]): AdminOrderAdjustments {
  return { role: 'origin', supplements: [], corrections };
}

const BILLABLE: AdminOrderBillable = {
  subtotalCents: 5_000,
  discountCents: 0,
  voucherDiscountCents: 0,
  deliveryFeeCents: 0,
  lateFeeCents: 0,
  vatCents: 275,
  totalCents: 5_275,
  pretaxCents: 5_000,
  settledOn: '2026-12-01',
};

describe('correctedLineLabels', () => {
  it('dit commandé et livré pour les articles de la correction en vigueur', () => {
    const labels = correctedLineLabels(
      origin([
        correction({
          current: false,
          articles: [
            { sku: 'OLD', productName: 'Vieux', saleUnit: 'piece', ordered: 3, delivered: 1 },
          ],
        }),
        correction({
          articles: [
            {
              sku: 'BURGER',
              productName: 'Pain burger',
              saleUnit: 'piece',
              ordered: 80,
              delivered: 50,
            },
            {
              sku: 'COMTE',
              productName: 'Comté',
              saleUnit: 'weight',
              ordered: 1_250,
              delivered: 750,
            },
          ],
        }),
      ]),
    );
    expect(labels.get('BURGER')).toBe('80 commandés · 50 livrés');
    expect(labels.get('COMTE')).toMatch(/kg commandés · 750 g livrés$/);
    expect(labels.has('OLD')).toBe(false);
  });

  /**
   * Régression : la fiche disait « 50 commandés · 0 livrés » d'articles partis
   * sous un geste commercial, sur leur complément (ORD-548, ORD-788).
   */
  it('des articles partis sous un geste commercial comptent livrés, et disent où ils sont', () => {
    const gestured = (ordered: number, delivered: number, quantity: number) =>
      correctedLineLabels(
        origin([
          correction({
            articles: [
              {
                sku: 'SANDWICH',
                productName: 'Pain sandwich',
                saleUnit: 'piece',
                ordered,
                delivered,
                gestures: [{ orderId: 'ord_788', orderNumber: 'ORD-788', quantity }],
              },
            ],
          }),
        ]),
      ).get('SANDWICH');

    expect(gestured(50, 0, 50)).toBe(
      '50 commandés · 50 livrés, dont 50 en geste commercial, voir ORD-788',
    );
    expect(gestured(80, 30, 20)).toBe(
      '80 commandés · 50 livrés, dont 20 en geste commercial, voir ORD-788',
    );
  });

  const SANDWICH = {
    sku: 'SANDWICH',
    productName: 'Pain sandwich',
    saleUnit: 'piece',
    ordered: 50,
    delivered: 50,
  } as const;

  it('les gestes que le bon porte se disent sous la ligne, sans leur motif', () => {
    const labels = correctedLineLabels(
      origin([
        correction({
          articles: [
            {
              ...SANDWICH,
              noteGestures: [
                { quantity: 10, mode: 'offered', value: null, reason: 'Article abîmé' },
                { quantity: 10, mode: 'percent', value: 5_000, reason: 'Autre — coins' },
                { quantity: 1, mode: 'unit_price', value: 62_000, reason: 'Retard' },
              ],
            },
          ],
        }),
      ]),
    );
    expect(labels.get('SANDWICH')).toBe(
      `50 commandés · 50 livrés, dont 10 offerts, 10 à −50 %, 1 à ${formatMillicents(62_000)} HT`,
    );
  });

  it('une correction remplacée dit où étaient les articles, et qu’ils sont revenus', () => {
    expect(
      correctedArticleGestures({
        ...SANDWICH,
        delivered: 44,
        gestures: [{ orderId: 'ord_792', orderNumber: 'ORD-792', quantity: 6, movedToNote: true }],
      }),
    ).toEqual({
      delivered: 50,
      mention: '6 en geste commercial, sur ORD-792, depuis repris sur ce bon',
    });
  });

  it('se tait sans rattrapage, sur un complément, ou sans articles servis', () => {
    expect(correctedLineLabels(null).size).toBe(0);
    expect(correctedLineLabels(origin([correction()])).size).toBe(0);
  });
});

describe('billedTotalRow', () => {
  it('dit le facturé TTC quand il diffère du total commandé', () => {
    expect(billedTotalRow({ settlement: 'paid', totalCents: 8_000 }, BILLABLE)).toEqual({
      key: 'billed',
      label: 'Facturé TTC',
      value: formatCents(5_275),
      strong: false,
    });
  });

  it('dit le facturé HT pour un pro au compte', () => {
    expect(billedTotalRow({ settlement: 'account', totalCents: 8_000 }, BILLABLE)).toMatchObject({
      label: 'Facturé HT',
      value: formatCents(5_000),
    });
  });

  it('se tait sans facturable, ou quand il égale le commandé', () => {
    // Une réponse d'avant `pretaxCents` : l'écran ne recalcule pas le HT, il se tait.
    const withoutPretax: AdminOrderBillable = {
      subtotalCents: BILLABLE.subtotalCents,
      discountCents: BILLABLE.discountCents,
      voucherDiscountCents: BILLABLE.voucherDiscountCents,
      deliveryFeeCents: BILLABLE.deliveryFeeCents,
      lateFeeCents: BILLABLE.lateFeeCents,
      vatCents: BILLABLE.vatCents,
      totalCents: BILLABLE.totalCents,
      settledOn: BILLABLE.settledOn,
    };
    expect(billedTotalRow({ settlement: 'account', totalCents: 8_000 }, withoutPretax)).toBeNull();
    expect(billedTotalRow({ settlement: 'paid', totalCents: 8_000 }, null)).toBeNull();
    expect(billedTotalRow({ settlement: 'paid', totalCents: 5_275 }, BILLABLE)).toBeNull();
  });
});

describe('orderHeadAmounts', () => {
  const ORDER = {
    settlement: 'account',
    status: 'fulfilled',
    pretaxCents: 8_000,
    totalCents: 8_440,
  } as const;

  it('le facturé passe en tête quand il diffère, le commandé reste dit', () => {
    expect(orderHeadAmounts(ORDER, BILLABLE)).toEqual({
      total: { cents: 5_000, basis: 'HT' },
      ordered: { cents: 8_000, basis: 'HT' },
    });
    expect(orderHeadAmounts({ ...ORDER, settlement: 'paid' }, BILLABLE)).toEqual({
      total: { cents: 5_275, basis: 'TTC' },
      ordered: { cents: 8_440, basis: 'TTC' },
    });
  });

  it('le commandé seul sans facturable, égal, ou sur une commande annulée', () => {
    const alone = { total: { cents: 8_000, basis: 'HT' }, ordered: null };
    expect(orderHeadAmounts(ORDER, null)).toEqual(alone);
    expect(orderHeadAmounts(ORDER, { ...BILLABLE, pretaxCents: 8_000 })).toEqual(alone);
    expect(orderHeadAmounts({ ...ORDER, status: 'cancelled' }, BILLABLE)).toEqual(alone);
  });
});
