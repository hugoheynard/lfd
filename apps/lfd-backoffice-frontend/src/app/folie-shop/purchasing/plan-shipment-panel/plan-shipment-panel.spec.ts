import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { LOCATIONS } from '../../stock/__tests__/stock-fixture';
import { settled } from '../../stock/__tests__/settled';
import { StockLocationsService } from '../../stock/data/stock-locations.service';
import { grant, WRITE } from '../__tests__/purchasing-fixture';
import { ShipmentsService } from '../data/shipments.service';
import { PlanShipmentPanel } from './plan-shipment-panel';

describe('PlanShipmentPanel', () => {
  it('crée le conteneur une fois, l’arrivée restant inconnue si elle n’est pas dite', async () => {
    const plan = vi.fn(async () => ({ id: 'shp_new' }));
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        grant([...WRITE, 'folie_shop_stock:read']),
        { provide: ShipmentsService, useValue: { plan } },
        { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
        { provide: FoldPanelRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(PlanShipmentPanel);
    await settled(fixture);
    const panel = fixture.componentInstance;
    panel.reference.set(' MSCU-2 ');
    expect(panel.canSubmit()).toBe(false);
    panel.destinationId.set('loc_w');
    await Promise.all([panel.submit(), panel.submit()]);
    expect(plan).toHaveBeenCalledExactlyOnceWith(
      {
        reference: 'MSCU-2',
        carrier: null,
        destinationLocationId: 'loc_w',
        expectedArrivalOn: null,
      },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledWith('shp_new');
  });
});
