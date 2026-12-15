import { TestBed } from '@angular/core/testing';
import type { FolieShopShipmentStatus } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { LOCATIONS } from '../../stock/__tests__/stock-fixture';
import { SHIPMENT } from '../__tests__/purchasing-fixture';
import { ShipmentsService } from '../data/shipments.service';
import { ShipmentDetailsCard } from './shipment-details-card';

async function render(status: FolieShopShipmentStatus) {
  const api = {
    changeDetails: vi.fn(async () => undefined),
    changeDestination: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: ShipmentsService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(ShipmentDetailsCard);
  fixture.componentRef.setInput('shipment', { ...SHIPMENT, status });
  fixture.componentRef.setInput('warehouses', { state: 'ready', locations: LOCATIONS });
  fixture.componentRef.setInput('canWrite', true);
  await fixture.whenStable();
  return { card: fixture.componentInstance, root: fixture.nativeElement as HTMLElement, api };
}

describe('ShipmentDetailsCard', () => {
  it('n’envoie que ce qui a changé', async () => {
    const { card, api } = await render('planned');
    expect(card.canSave()).toBe(false);
    card.destinationId.set('loc_autre');
    await card.save();
    expect(api.changeDestination).toHaveBeenCalledWith('shp_1', 'loc_autre');
    expect(api.changeDetails).not.toHaveBeenCalled();
  });

  it('arrivé, sa destination ne change plus, sa référence oui', async () => {
    const { root } = await render('arrived');
    expect(root.querySelector('app-warehouse-field')).toBeNull();
    expect(root.querySelector('form')).not.toBeNull();
    expect(root.textContent).toContain('Entrepôt de Lyon');
  });

  it('réceptionné, se lit sans formulaire', async () => {
    expect((await render('received')).root.querySelector('form')).toBeNull();
  });
});
