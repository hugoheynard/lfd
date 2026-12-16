import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopPurchaseOrderView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { ORDER } from '../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { OrderDetailsCard } from './order-details-card';

async function render(order: FolieShopPurchaseOrderView = ORDER) {
  const api = {
    changeEstimatedArrival: vi.fn(async () => undefined),
    changeSupplierReference: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: PurchaseOrdersService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(OrderDetailsCard);
  fixture.componentRef.setInput('order', order);
  fixture.componentRef.setInput('warehouse', 'Entrepôt de Lyon');
  fixture.componentRef.setInput('canWrite', true);
  await fixture.whenStable();
  return { card: fixture.componentInstance, root: fixture.nativeElement as HTMLElement, api };
}

describe('OrderDetailsCard', () => {
  it('n’envoie que ce qui a changé', async () => {
    const { card, api } = await render();
    expect(card.canSave()).toBe(false);
    card.supplierReference.set(' NB-77 ');
    await card.save();
    expect(api.changeSupplierReference).toHaveBeenCalledWith('po_1', 'NB-77');
    expect(api.changeEstimatedArrival).not.toHaveBeenCalled();
  });

  it('vider la référence l’efface', async () => {
    const { card, api } = await render({ ...ORDER, supplierReference: 'NB-77' });
    card.supplierReference.set('');
    await card.save();
    expect(api.changeSupplierReference).toHaveBeenCalledWith('po_1', null);
  });

  it('soldée, se lit sans formulaire', async () => {
    const { root } = await render({ ...ORDER, status: 'closed' });
    expect(root.querySelector('form')).toBeNull();
    expect(root.textContent).toContain('1er mars 2020');
  });
});
