import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopShipmentStatus, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { settled } from '../../stock/__tests__/settled';
import { StockLocationsService } from '../../stock/data/stock-locations.service';
import { grant, READ, SHIPMENT, WRITE } from '../__tests__/purchasing-fixture';
import { PurchasingValueService } from '../data/purchasing-value.service';
import { ShipmentsService } from '../data/shipments.service';
import { ShipmentPage } from './shipment-page';

async function render(
  status: FolieShopShipmentStatus,
  granted: readonly StaffPermission[] = WRITE,
) {
  TestBed.resetTestingModule();
  const api = {
    one: vi.fn(async () => ({ ...SHIPMENT, status })),
    cancel: vi.fn(async () => undefined),
    declareLost: vi.fn(async () => undefined),
  };
  const costsOf = vi.fn(() => new Promise(() => undefined));
  const locations = vi.fn(async () => []);
  const refused = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: NotifyService, useValue: { success: () => {}, error: () => {}, refused } },
      { provide: ShipmentsService, useValue: api },
      { provide: PurchasingValueService, useValue: { costsOf } },
      { provide: StockLocationsService, useValue: { list: locations } },
    ],
  });
  const fixture = TestBed.createComponent(ShipmentPage);
  fixture.componentRef.setInput('id', 'shp_1');
  await settled(fixture);
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    costsOf,
    locations,
    refused,
  };
}

describe('ShipmentPage', () => {
  it('prévu s’annule, en route se déclare perdu, arrivé ni l’un ni l’autre', async () => {
    const planned = (await render('planned')).root;
    expect(planned.querySelector('[data-cancel]')).not.toBeNull();
    expect(planned.querySelector('[data-lost]')).toBeNull();
    const sailing = (await render('in_transit')).root;
    expect(sailing.querySelector('[data-cancel]')).toBeNull();
    expect(sailing.querySelector('[data-lost]')).not.toBeNull();
    const arrived = (await render('arrived')).root;
    expect(arrived.querySelector('[data-cancel], [data-lost]')).toBeNull();
  });

  it('sans le droit de la valeur ni celui du stock, n’appelle ni frais ni entrepôts', async () => {
    const { root, costsOf, locations } = await render('planned', READ);
    expect(root.querySelector('app-shipment-costs-card')).toBeNull();
    expect(costsOf).not.toHaveBeenCalled();
    expect(locations).not.toHaveBeenCalled();
    expect(root.querySelector('[data-cancel]')).toBeNull();
    const allowed = await render('planned', [...READ, 'folie_shop_stock_value:read']);
    expect(allowed.costsOf).toHaveBeenCalledWith('shp_1');
  });

  it('un double clic ne le déclare perdu qu’une fois, puis le relit', async () => {
    const { page, api } = await render('in_transit');
    await Promise.all([page.declareLost(), page.declareLost()]);
    expect(api.declareLost).toHaveBeenCalledTimes(1);
    expect(api.one).toHaveBeenCalledTimes(2);
  });

  it('refusé à l’annulation, montre le refus du serveur', async () => {
    const { page, api, refused } = await render('planned');
    const error = new Error('déjà parti');
    api.cancel.mockRejectedValueOnce(error);
    await page.cancel();
    expect(refused).toHaveBeenCalledWith(error, 'Le conteneur n’a pas pu être annulé.');
    expect(api.one).toHaveBeenCalledTimes(1);
  });
});
