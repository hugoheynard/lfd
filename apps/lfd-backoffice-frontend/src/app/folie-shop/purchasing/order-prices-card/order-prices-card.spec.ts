import { TestBed } from '@angular/core/testing';
import type {
  FolieShopPurchaseOrderPricingView,
  FolieShopPurchaseOrderView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { settled } from '../../stock/__tests__/settled';
import { DRAFT, grant, ORDER } from '../__tests__/purchasing-fixture';
import { PurchasingValueService } from '../data/purchasing-value.service';
import { OrderPricesCard } from './order-prices-card';

const VALUE: readonly StaffPermission[] = [
  'folie_shop_stock_value:read',
  'folie_shop_stock_value:write',
];

const PRICING: FolieShopPurchaseOrderPricingView = {
  orderId: 'po_1',
  reference: 'PO-TEST-0001',
  currencyCode: 'USD',
  exponent: 2,
  lines: [
    { lineId: 'line_1', position: 1, pieces: 120, unitPriceMinor: 450, totalMinor: 54_000 },
    { lineId: 'line_2', position: 2, pieces: 50, unitPriceMinor: null, totalMinor: null },
  ],
  totalMinor: null,
};

async function render(
  order: FolieShopPurchaseOrderView = DRAFT,
  pricing = PRICING,
  granted = VALUE,
) {
  const setUnitPrice = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      grant(granted),
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      {
        provide: PurchasingValueService,
        useValue: { pricingOf: async () => pricing, setUnitPrice },
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderPricesCard);
  fixture.componentRef.setInput('order', order);
  let changed = 0;
  fixture.componentInstance.changed.subscribe(() => (changed += 1));
  await settled(fixture);
  return {
    fixture,
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    setUnitPrice,
    changed: () => changed,
  };
}

describe('OrderPricesCard', () => {
  it('envoie le prix en unité mineure, et seulement ceux qui changent', async () => {
    const { card, setUnitPrice, changed } = await render();
    card.type('line_1', '4,50');
    expect(card.canSave()).toBe(false);
    card.type('line_2', '1,15');
    await card.save();
    expect(setUnitPrice).toHaveBeenCalledExactlyOnceWith('po_1', 'line_2', 115);
    expect(changed()).toBe(1);
  });

  it('n’arrondit pas : un prix plus fin que la devise n’est pas envoyé', async () => {
    const { card } = await render();
    card.type('line_2', '1,155');
    expect(card.canSave()).toBe(false);
  });

  it('lit l’exposant du serveur : des yens sont entiers', async () => {
    const { card, setUnitPrice } = await render(DRAFT, {
      ...PRICING,
      currencyCode: 'JPY',
      exponent: 0,
    });
    card.type('line_2', '1,5');
    expect(card.canSave()).toBe(false);
    card.type('line_2', '1200');
    await card.save();
    expect(setUnitPrice).toHaveBeenCalledWith('po_1', 'line_2', 1200);
  });

  it('un refus au milieu garde la saisie qui n’est pas passée et fait relire', async () => {
    const { card, setUnitPrice, changed } = await render();
    card.type('line_1', '5');
    card.type('line_2', '6');
    setUnitPrice.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('refus'));
    await card.save();
    expect(setUnitPrice).toHaveBeenCalledTimes(2);
    expect(changed()).toBe(1);
    expect(card.canSave()).toBe(true);
    await card.save();
    expect(setUnitPrice).toHaveBeenLastCalledWith('po_1', 'line_2', 600);
    expect(setUnitPrice).toHaveBeenCalledTimes(3);
  });

  it('passée, ou sans le droit d’écrire, se lit sans champ', async () => {
    const { root } = await render(ORDER, { ...PRICING, totalMinor: 123_450 });
    expect(root.querySelector('fold-input')).toBeNull();
    expect(root.querySelector('[data-total]')?.textContent).toContain('1\u202f234,50\u00a0USD');
  });
});
