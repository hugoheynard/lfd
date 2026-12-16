import { TestBed } from '@angular/core/testing';
import type { FolieShopShipmentView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { SHIPMENT } from '../__tests__/purchasing-fixture';
import { ShipmentsService } from '../data/shipments.service';
import { ShipmentDatesCard } from './shipment-dates-card';

async function render(change: Partial<FolieShopShipmentView>, canWrite = true) {
  TestBed.resetTestingModule();
  const api = {
    depart: vi.fn(async () => undefined),
    arrive: vi.fn(async () => undefined),
    changeExpectedArrival: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: ShipmentsService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(ShipmentDatesCard);
  fixture.componentRef.setInput('shipment', { ...SHIPMENT, ...change });
  fixture.componentRef.setInput('canWrite', canWrite);
  let changed = 0;
  fixture.componentInstance.changed.subscribe(() => (changed += 1));
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    card: fixture.componentInstance,
    root,
    gestures: () =>
      ['eta', 'depart', 'arrive'].filter((name) => root.querySelector(`[data-${name}]`) !== null),
    api,
    changed: () => changed,
  };
}

describe('ShipmentDatesCard', () => {
  it('ne propose que les gestes de l’état', async () => {
    expect((await render({})).gestures()).toEqual(['eta', 'depart']);
    expect((await render({ status: 'in_transit' })).gestures()).toEqual([
      'eta',
      'depart',
      'arrive',
    ]);
    expect((await render({ status: 'arrived' })).gestures()).toEqual(['arrive']);
    expect((await render({ status: 'received' })).gestures()).toEqual([]);
    expect((await render({}, false)).gestures()).toEqual([]);
  });

  it('vide, dit ce qui manque pour partir', async () => {
    const { root, gestures } = await render({ lines: [] });
    expect(gestures()).toEqual(['eta']);
    expect(root.querySelector('[data-empty-shipment]')).not.toBeNull();
  });

  it('constate puis fait relire ; refusé, ne fait rien relire', async () => {
    const { card, api, changed } = await render({ status: 'in_transit' });
    api.arrive.mockRejectedValueOnce(new Error('précède le départ'));
    await card.arrive('2020-02-01');
    expect(changed()).toBe(0);
    await card.arrive('2020-03-04');
    expect(api.arrive).toHaveBeenLastCalledWith('shp_1', '2020-03-04');
    expect(changed()).toBe(1);
  });
});
