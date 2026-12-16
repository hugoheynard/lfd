import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopShipmentStatus, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { settled } from '../../stock/__tests__/settled';
import { grant, READ, SHIPMENT, WAREHOUSES, WRITE } from '../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../data/purchasing-references.service';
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
  const warehouses = vi.fn(async () => WAREHOUSES);
  const refused = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: NotifyService, useValue: { success: () => {}, error: () => {}, refused } },
      { provide: ShipmentsService, useValue: api },
      { provide: PurchasingValueService, useValue: { costsOf } },
      { provide: PurchasingReferencesService, useValue: { warehouses } },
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
    warehouses,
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

  it('sans le droit de la valeur, n’appelle pas les frais, et nomme l’entrepôt', async () => {
    const { root, costsOf, warehouses } = await render('planned', READ);
    expect(root.querySelector('app-shipment-costs-card')).toBeNull();
    expect(costsOf).not.toHaveBeenCalled();
    expect(warehouses).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain('Entrepôt de Lyon');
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
