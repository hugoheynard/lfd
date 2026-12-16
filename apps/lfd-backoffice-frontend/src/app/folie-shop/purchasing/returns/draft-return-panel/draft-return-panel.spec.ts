import { TestBed } from '@angular/core/testing';
import type { FolieShopPurchaseOrderStatus } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { ORDER, SUPPLIER } from '../../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../../data/purchase-orders.service';
import { SuppliersService } from '../../data/suppliers.service';
import { SupplierReturnsService } from '../data/supplier-returns.service';
import { DraftReturnPanel } from './draft-return-panel';

const OTHER = { ...ORDER, id: 'po_x', reference: 'PO-AUTRE', supplierId: 'sup_x' };

describe('DraftReturnPanel', () => {
  it('propose les commandes du fournisseur, et part une fois, l’origine restant facultative', async () => {
    const draft = vi.fn(async () => ({ id: 'ret_new' }));
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: SupplierReturnsService, useValue: { draft } },
        { provide: SuppliersService, useValue: { list: async () => [SUPPLIER] } },
        {
          provide: PurchaseOrdersService,
          useValue: {
            list: async (status: FolieShopPurchaseOrderStatus) =>
              status === 'closed' ? [ORDER, OTHER] : [],
          },
        },
        { provide: FoldPanelRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(DraftReturnPanel);
    await settled(fixture);
    const panel = fixture.componentInstance;
    expect(panel.canSubmit()).toBe(false);
    panel.chooseSupplier('sup_1');
    expect(panel.orderOptions().map(({ value }) => value)).toEqual(['po_1']);
    await Promise.all([panel.submit(), panel.submit()]);
    expect(draft).toHaveBeenCalledExactlyOnceWith(
      { supplierId: 'sup_1', orderId: null },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledWith('ret_new');
  });
});
