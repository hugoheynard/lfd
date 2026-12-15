import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopPurchaseOrderView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { LOCATIONS } from '../../stock/__tests__/stock-fixture';
import { settled } from '../../stock/__tests__/settled';
import { StockLocationsService } from '../../stock/data/stock-locations.service';
import { DRAFT, grant, ORDER, READ, WRITE } from '../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { PurchasingValueService } from '../data/purchasing-value.service';
import { PurchaseOrderPage } from './purchase-order-page';

async function render(
  order: FolieShopPurchaseOrderView,
  granted: readonly StaffPermission[] = WRITE,
) {
  const api = {
    one: vi.fn(async () => order),
    toShip: vi.fn(async () => []),
    place: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
  };
  const pricingOf = vi.fn(() => new Promise(() => undefined));
  const locations = vi.fn(async () => LOCATIONS);
  const refused = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: NotifyService, useValue: { success: () => {}, error: () => {}, refused } },
      { provide: PurchaseOrdersService, useValue: api },
      { provide: PurchasingValueService, useValue: { pricingOf } },
      { provide: StockLocationsService, useValue: { list: locations } },
    ],
  });
  const fixture = TestBed.createComponent(PurchaseOrderPage);
  fixture.componentRef.setInput('id', order.id);
  await settled(fixture);
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    pricingOf,
    locations,
    refused,
  };
}

describe('PurchaseOrderPage', () => {
  it('sans le droit de la valeur, ni carte de prix ni appel', async () => {
    const { root, pricingOf } = await render(ORDER);
    expect(root.querySelector('app-order-prices-card')).toBeNull();
    expect(pricingOf).not.toHaveBeenCalled();
  });

  it('avec le droit de la valeur, lit les prix par leur route', async () => {
    const { root, pricingOf } = await render(ORDER, [...READ, 'folie_shop_stock_value:read']);
    expect(root.querySelector('app-order-prices-card')).not.toBeNull();
    expect(pricingOf).toHaveBeenCalledWith('po_1');
  });

  it('nomme l’entrepôt sous le droit du stock, et n’appelle rien sans lui', async () => {
    const without = await render(ORDER);
    expect(without.locations).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const { root } = await render(ORDER, [...READ, 'folie_shop_stock:read']);
    expect(root.textContent).toContain('Entrepôt de Lyon');
  });

  it('une ligne sans prix retient la commande et dit à qui s’adresser', async () => {
    const [first, ...rest] = DRAFT.lines;
    const lines = first === undefined ? [] : [{ ...first, priced: false }, ...rest];
    const { root } = await render({ ...DRAFT, lines });
    expect(root.querySelector('[data-place]')).toBeNull();
    expect(root.querySelector('[data-blocker]')?.textContent).toContain('Valeur du stock');
  });

  it('un brouillon se passe puis se relit ; il ne se solde pas', async () => {
    const { page, root, api } = await render(DRAFT);
    expect(root.querySelector('[data-place]')).not.toBeNull();
    expect(root.querySelector('[data-close]')).toBeNull();
    expect(api.toShip).not.toHaveBeenCalled();
    await Promise.all([page.place(), page.place()]);
    expect(api.place).toHaveBeenCalledExactlyOnceWith('po_1');
    expect(api.one).toHaveBeenCalledTimes(2);
  });

  it('refusée à l’annulation, montre le refus du serveur', async () => {
    const { page, api, refused } = await render(ORDER);
    const error = new Error('MSCU-1 en emporte des pièces');
    api.cancel.mockRejectedValueOnce(error);
    await page.cancel();
    expect(refused).toHaveBeenCalledWith(error, 'La commande n’a pas pu être annulée.');
  });

  it('soldée ou lue sans droit d’écriture, ne montre aucun geste', async () => {
    const closed = await render({ ...ORDER, status: 'closed' });
    const reader = closed.root.querySelector('[data-close], [data-cancel], [data-place]');
    expect(reader).toBeNull();
    TestBed.resetTestingModule();
    const { root } = await render(ORDER, READ);
    expect(root.querySelector('[data-close], [data-cancel], [data-place]')).toBeNull();
  });
});
