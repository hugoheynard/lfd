import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopShipmentStatus } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { SHIPMENT } from '../__tests__/purchasing-fixture';
import { ShipmentsService } from '../data/shipments.service';
import { ShipmentLinesCard } from './shipment-lines-card';

async function render(status: FolieShopShipmentStatus) {
  const api = { setLine: vi.fn(async () => undefined), removeLine: vi.fn(async () => undefined) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: ShipmentsService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(ShipmentLinesCard);
  fixture.componentRef.setInput('shipment', { ...SHIPMENT, status });
  fixture.componentRef.setInput('canWrite', true);
  let changed = 0;
  fixture.componentInstance.changed.subscribe(() => (changed += 1));
  await fixture.whenStable();
  return {
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    changed: () => changed,
  };
}

describe('ShipmentLinesCard', () => {
  it('se corrige encore en route, plus une fois arrivé', async () => {
    expect((await render('in_transit')).root.querySelector('[data-fill]')).not.toBeNull();
    TestBed.resetTestingModule();
    const { root } = await render('arrived');
    expect(root.querySelector('[data-fill], [data-remove-line], fold-number-input')).toBeNull();
    expect(root.textContent).toContain('30');
  });

  it('envoie la quantité totale de l’article, et rien pour un champ vidé', async () => {
    const { card, api, changed } = await render('planned');
    card.type('item_m', null);
    expect(card.canSave()).toBe(false);
    card.type('item_m', 45);
    await card.save();
    expect(api.setLine).toHaveBeenCalledExactlyOnceWith('shp_1', 'item_m', 45);
    expect(changed()).toBe(1);
  });
});
