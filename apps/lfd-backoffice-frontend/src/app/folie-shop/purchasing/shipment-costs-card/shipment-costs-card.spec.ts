import { TestBed } from '@angular/core/testing';
import type {
  AddFolieShopLandedCostPayload,
  FolieShopLandedCostsView,
  FolieShopShipmentStatus,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { settled } from '../../stock/__tests__/settled';
import { panelsDouble } from '../../stock/receiving/__tests__/receipt-fixture';
import { grant, SHIPMENT } from '../__tests__/purchasing-fixture';
import { PurchasingValueService } from '../data/purchasing-value.service';
import type { ReasonPanelData } from '../reason-panel/reason-panel';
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
  reversed: [],
  totalCents: 125_050,
};

const FREIGHT: AddFolieShopLandedCostPayload = {
  kind: 'freight',
  amountCents: 125_015,
  invoiceReference: null,
  allocation: 'value',
};

async function render(
  status: FolieShopShipmentStatus = 'planned',
  granted = VALUE,
  costs: FolieShopLandedCostsView = COSTS,
) {
  TestBed.resetTestingModule();
  const api = {
    costsOf: vi.fn(async () => costs),
    addCost: vi.fn(async () => ({ id: 'cost_new' })),
    addLateCost: vi.fn(async () => ({ id: 'cost_new' })),
    reverseLateCost: vi.fn(async () => undefined),
    withdrawCost: vi.fn(async () => undefined),
  };
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({
    providers: [
      grant(granted),
      panels.provider,
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: PurchasingValueService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(ShipmentCostsCard);
  fixture.componentRef.setInput('shipment', { ...SHIPMENT, status });
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { card: fixture.componentInstance, root, api, open: panels.open };
}

describe('ShipmentCostsCard', () => {
  it('avant la réception, un double clic n’ajoute qu’un frais, puis relit', async () => {
    const { card, api } = await render();
    const form = { clear: vi.fn() };
    await Promise.all([card.add(FREIGHT, form), card.add(FREIGHT, form)]);
    expect(api.addCost).toHaveBeenCalledExactlyOnceWith('shp_1', FREIGHT, expect.any(String));
    expect(api.addLateCost).not.toHaveBeenCalled();
    expect(api.costsOf).toHaveBeenCalledTimes(2);
    expect(form.clear).toHaveBeenCalledTimes(1);
  });

  it('réceptionné, le frais passe par la route des tardifs et s’annule avec un motif', async () => {
    const { card, root, api, open } = await render('received');
    await card.add(FREIGHT, { clear: () => undefined });
    expect(api.addLateCost).toHaveBeenCalledTimes(1);
    expect(api.addCost).not.toHaveBeenCalled();
    expect(root.querySelector('[data-withdraw]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-reverse]')?.click();
    const config = open.mock.calls[0]?.[1].data as ReasonPanelData;
    await config.send('Saisi deux fois');
    expect(api.reverseLateCost).toHaveBeenCalledWith('shp_1', 'cost_1', 'Saisi deux fois');
  });

  it('un frais d’avant la réception ne s’annule plus après elle', async () => {
    const costs = COSTS.costs.map((cost) => ({ ...cost, late: false }));
    const { root } = await render('received', VALUE, { ...COSTS, costs });
    expect(root.querySelector('[data-reverse], [data-withdraw]')).toBeNull();
    expect(root.querySelector('[data-add-cost]')).not.toBeNull();
  });

  it('montre les annulés à part, avec leur motif, hors du total', async () => {
    const reversal = { at: '2020-02-02T09:00:00.000Z', reason: 'Saisi deux fois' };
    const reversed = COSTS.costs.map((cost) => ({ ...cost, id: 'cost_0', reversal }));
    const { root } = await render('received', VALUE, { ...COSTS, reversed });
    expect(root.querySelector('[data-reversed]')?.textContent).toContain('Saisi deux fois');
    expect(root.querySelector('[data-total]')?.textContent).toContain('250,50');
  });

  it('annulé, ou sans le droit d’écrire, se lit sans geste', async () => {
    const gestures = '[data-add-cost], [data-withdraw], [data-reverse]';
    expect((await render('cancelled')).root.querySelector(gestures)).toBeNull();
    const reader = await render('received', ['folie_shop_stock_value:read']);
    expect(reader.root.querySelector(gestures)).toBeNull();
    expect(reader.root.textContent).toContain('Transport, connu après la réception');
  });
});
