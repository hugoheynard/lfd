import { TestBed } from '@angular/core/testing';
import type {
  FolieShopLandedCostsView,
  FolieShopShipmentStatus,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { settled } from '../../stock/__tests__/settled';
import { grant, SHIPMENT } from '../__tests__/purchasing-fixture';
import { PurchasingValueService } from '../data/purchasing-value.service';
import { ShipmentCostsCard } from './shipment-costs-card';

const VALUE: readonly StaffPermission[] = [
  'folie_shop_stock_value:read',
  'folie_shop_stock_value:write',
];
const COSTS: FolieShopLandedCostsView = {
  shipmentId: 'shp_1',
  reference: 'MSCU-1',
  costs: [
    {
      id: 'cost_1',
      kind: 'freight',
      amountCents: 125_050,
      invoiceReference: null,
      allocation: 'value',
      addedAt: '2020-02-01T09:00:00.000Z',
      late: true,
    },
  ],
  totalCents: 125_050,
};

async function render(status: FolieShopShipmentStatus = 'planned', granted = VALUE) {
  TestBed.resetTestingModule();
  const api = {
    costsOf: vi.fn(async () => COSTS),
    addCost: vi.fn(async () => ({ id: 'cost_new' })),
    withdrawCost: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      grant(granted),
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: PurchasingValueService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(ShipmentCostsCard);
  fixture.componentRef.setInput('shipment', { ...SHIPMENT, status });
  await settled(fixture);
  return { card: fixture.componentInstance, root: fixture.nativeElement as HTMLElement, api };
}

describe('ShipmentCostsCard', () => {
  it('envoie des centimes entiers, une seule fois, puis relit', async () => {
    const { card, api } = await render();
    card.amount.set('1 250,15');
    card.kind.set('customs_duty');
    await Promise.all([card.add(), card.add()]);
    expect(api.addCost).toHaveBeenCalledExactlyOnceWith(
      'shp_1',
      { kind: 'customs_duty', amountCents: 125_015, invoiceReference: null, allocation: 'value' },
      expect.any(String),
    );
    expect(api.costsOf).toHaveBeenCalledTimes(2);
    expect(card.amount()).toBe('');
  });

  it('n’envoie ni zéro, ni un montant plus fin que le centime', async () => {
    const { card } = await render();
    for (const raw of ['0', '12,345', '']) {
      card.amount.set(raw);
      expect(card.canAdd()).toBe(false);
    }
  });

  it('réceptionné, ou sans le droit d’écrire, se lit sans geste', async () => {
    const received = await render('received');
    expect(received.root.querySelector('[data-add-cost], [data-withdraw]')).toBeNull();
    expect(received.root.querySelector('[data-total]')?.textContent).toContain('250,50');
    expect(received.root.textContent).toContain('Transport, connu après la réception');
    const reader = await render('planned', ['folie_shop_stock_value:read']);
    expect(reader.root.querySelector('[data-add-cost], [data-withdraw]')).toBeNull();
  });
});
