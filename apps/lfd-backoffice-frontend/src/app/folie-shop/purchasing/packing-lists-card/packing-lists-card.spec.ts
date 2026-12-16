import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopShipmentView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../stock/__tests__/settled';
import { SHIPMENT, SUPPLIER } from '../__tests__/purchasing-fixture';
import { ShipmentsService } from '../data/shipments.service';
import { SuppliersService } from '../data/suppliers.service';
import { PackingListsCard } from './packing-lists-card';

const WITH_LIST: FolieShopShipmentView = {
  ...SHIPMENT,
  packingLists: [
    {
      id: 'list_1',
      supplierId: 'sup_1',
      fileName: 'colisage.csv',
      importedAt: '2020-02-01T09:00:00.000Z',
      cartons: [{ number: 'C-1', lines: [{ sku: 'FS-A-M', pieces: 30, article: null }] }],
    },
  ],
};

async function render(shipment: FolieShopShipmentView) {
  TestBed.resetTestingModule();
  const one = vi.fn(async () => SUPPLIER);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SuppliersService, useValue: { one } },
      { provide: ShipmentsService, useValue: {} },
    ],
  });
  const fixture = TestBed.createComponent(PackingListsCard);
  fixture.componentRef.setInput('shipment', shipment);
  fixture.componentRef.setInput('canWrite', true);
  await settled(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, one };
}

describe('PackingListsCard', () => {
  it('dit le fournisseur et ses cartons, sans relire un nom déjà lu', async () => {
    const { fixture, root, one } = await render(WITH_LIST);
    expect(root.textContent).toContain('Atelier Ningbo');
    expect(root.textContent).toContain('FS-A-M × 30');
    fixture.componentRef.setInput('shipment', { ...WITH_LIST });
    await settled(fixture);
    expect(one).toHaveBeenCalledTimes(1);
  });

  it('ne propose l’import que tant que le contenu se corrige', async () => {
    expect((await render(SHIPMENT)).root.querySelector('[data-import]')).not.toBeNull();
    const arrived = await render({ ...WITH_LIST, status: 'arrived' });
    expect(arrived.root.querySelector('[data-import]')).toBeNull();
  });
});
