import type {
  AdminOrderAdjustments,
  AdminOrderBillable,
  AdminOriginCorrection,
} from '@lfd/contracts';

import { billedTotalRow, correctedLineLabels } from '../order-corrections';
import { formatCents } from '../order-format';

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
