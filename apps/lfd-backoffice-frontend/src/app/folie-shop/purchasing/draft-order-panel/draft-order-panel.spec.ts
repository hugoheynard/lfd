import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../stock/__tests__/settled';
import { SUPPLIER, WAREHOUSES } from '../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import {
  PurchasingReferencesService,
  type WarehousesRead,
} from '../data/purchasing-references.service';
import { SuppliersService } from '../data/suppliers.service';
import { DraftOrderPanel } from './draft-order-panel';

async function render(warehouses = vi.fn(async (): Promise<WarehousesRead> => WAREHOUSES)) {
  const draft = vi.fn(async () => ({ id: 'po_new' }));
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: PurchaseOrdersService, useValue: { draft } },
      { provide: SuppliersService, useValue: { list: async () => [SUPPLIER] } },
      { provide: PurchasingReferencesService, useValue: { warehouses } },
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
    warehouses,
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

  it('des entrepôts illisibles se disent, et se relisent', async () => {
    const { root, warehouses } = await render(vi.fn(async () => ({ state: 'failed' as const })));
    root.querySelector<HTMLButtonElement>('[data-warehouses-failed] button')?.click();
    expect(warehouses).toHaveBeenCalledTimes(2);
  });
});
