import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { LOCATIONS } from '../../stock/__tests__/stock-fixture';
import { settled } from '../../stock/__tests__/settled';
import { StockLocationsService } from '../../stock/data/stock-locations.service';
import { grant, SUPPLIER, WRITE } from '../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { SuppliersService } from '../data/suppliers.service';
import { DraftOrderPanel } from './draft-order-panel';

async function render(granted = [...WRITE, 'folie_shop_stock:read' as const]) {
  const draft = vi.fn(async () => ({ id: 'po_new' }));
  const locations = vi.fn(async () => LOCATIONS);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      grant(granted),
      { provide: PurchaseOrdersService, useValue: { draft } },
      { provide: SuppliersService, useValue: { list: async () => [SUPPLIER] } },
      { provide: StockLocationsService, useValue: { list: locations } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(DraftOrderPanel);
  await settled(fixture);
  return {
    fixture,
    panel: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    draft,
    locations,
    close,
  };
}

describe('DraftOrderPanel', () => {
  it('commence le brouillon et laisse au serveur la date non saisie', async () => {
    const { panel, draft, close } = await render();
    panel.supplierId.set('sup_1');
    await panel.submit();
    expect(draft).not.toHaveBeenCalled();
    panel.destinationId.set('loc_w');
    await panel.submit();
    expect(draft).toHaveBeenCalledWith(
      {
        supplierId: 'sup_1',
        destinationLocationId: 'loc_w',
        estimatedArrivalOn: null,
        supplierReference: null,
      },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledWith('po_new');
  });

  it('dit la devise et la date que donneront les délais du fournisseur', async () => {
    const { fixture, panel, root } = await render();
    panel.supplierId.set('sup_1');
    await settled(fixture);
    expect(root.textContent).toContain('Ses prix seront en USD');
    expect(root.textContent).toContain('dans 75 jours');
  });

  it('sans le droit du stock, n’appelle pas les emplacements et dit ce qui manque', async () => {
    const { root, locations } = await render([...WRITE]);
    expect(locations).not.toHaveBeenCalled();
    expect(root.querySelector('[data-warehouses-forbidden]')).not.toBeNull();
  });
});
