import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { SUPPLIER, WAREHOUSES } from '../../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import { SuppliersService } from '../../data/suppliers.service';
import { OrderSourceFields } from './order-source-fields';

async function render(asksSupplier: boolean, list = vi.fn(async () => [SUPPLIER])) {
  const warehouses = vi.fn(async () => WAREHOUSES);
  TestBed.configureTestingModule({
    providers: [
      { provide: SuppliersService, useValue: { list } },
      { provide: PurchasingReferencesService, useValue: { warehouses } },
    ],
  });
  const fixture = TestBed.createComponent(OrderSourceFields);
  fixture.componentRef.setInput('asksSupplier', asksSupplier);
  fixture.componentRef.setInput('asksWarehouse', !asksSupplier);
  await settled(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, list, warehouses };
}

describe('OrderSourceFields', () => {
  it('ne demande, et ne lit, que ce qui manque', async () => {
    const { root, list, warehouses } = await render(false);
    expect(root.querySelector('app-warehouse-field')).not.toBeNull();
    expect(warehouses).toHaveBeenCalledOnce();
    expect(list).not.toHaveBeenCalled();
  });

  it('dit la panne des fournisseurs, et se relit', async () => {
    const { fixture, root, list } = await render(
      true,
      vi.fn(async () => [SUPPLIER]).mockRejectedValueOnce(new Error('réseau')),
    );
    root.querySelector<HTMLButtonElement>('[data-suppliers-failed] button')?.click();
    await settled(fixture);
    expect(list).toHaveBeenCalledTimes(2);
    expect(root.querySelector('fold-listbox')).not.toBeNull();
  });
});
