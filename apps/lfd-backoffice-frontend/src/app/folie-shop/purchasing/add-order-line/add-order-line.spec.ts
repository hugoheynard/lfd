import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { DRAFT, PACK } from '../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { SuppliersService } from '../data/suppliers.service';
import { AddOrderLine } from './add-order-line';

async function render() {
  const created = async (_id: string, _payload: unknown, _key: string) => ({ id: 'line_new' });
  const orders = { addPieceLine: vi.fn(created), addPackLine: vi.fn(created) };
  const packs = vi.fn(async () => [PACK]);
  TestBed.configureTestingModule({
    providers: [
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: PurchaseOrdersService, useValue: orders },
      { provide: SuppliersService, useValue: { packs } },
    ],
  });
  const fixture = TestBed.createComponent(AddOrderLine);
  fixture.componentRef.setInput('order', DRAFT);
  let added = 0;
  fixture.componentInstance.added.subscribe(() => (added += 1));
  await fixture.whenStable();
  return { form: fixture.componentInstance, orders, packs, added: () => added };
}

describe('AddOrderLine', () => {
  it('ajoute des pièces une seule fois, même au double clic, puis vide la saisie', async () => {
    const { form, orders, added } = await render();
    form.sku.set('fs-cap');
    form.count.set(50);
    await Promise.all([form.add(), form.add()]);
    expect(orders.addPieceLine).toHaveBeenCalledExactlyOnceWith(
      'po_1',
      { sku: 'FS-CAP', pieces: 50 },
      expect.any(String),
    );
    expect(added()).toBe(1);
    expect(form.sku()).toBe('');
  });

  it('ne lit les cartons qu’au choix « Par carton », et une fois', async () => {
    const { form, orders, packs } = await render();
    expect(packs).not.toHaveBeenCalled();
    await form.chooseMode('packs');
    await form.chooseMode('pieces');
    await form.chooseMode('packs');
    expect(packs).toHaveBeenCalledExactlyOnceWith('sup_1', 'active');
    form.packId.set('pack_1');
    form.count.set(10);
    await form.add();
    expect(orders.addPackLine).toHaveBeenCalledWith(
      'po_1',
      { packId: 'pack_1', packCount: 10 },
      expect.any(String),
    );
  });

  it('deux lignes voulues ont deux clés ; un réessai garde la sienne', async () => {
    const { form, orders } = await render();
    const fill = (): void => {
      form.sku.set('FS-CAP');
      form.count.set(5);
    };
    orders.addPieceLine.mockRejectedValueOnce(new Error('réseau'));
    fill();
    await form.add();
    await form.add();
    fill();
    await form.add();
    const keys = orders.addPieceLine.mock.calls.map((call) => call[2]);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[1]);
  });
});
