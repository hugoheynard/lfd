import { TestBed } from '@angular/core/testing';
import type { FolieShopPurchaseOrderView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { DRAFT, ORDER } from '../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { OrderLinesCard } from './order-lines-card';

const SHIPPED = new Map([
  ['item_s', 25],
  ['item_m', 30],
  ['item_c', 0],
]);

async function render(
  order: FolieShopPurchaseOrderView,
  shipped: ReadonlyMap<string, number> | null,
  canWrite = true,
) {
  TestBed.resetTestingModule();
  const removeLine = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [{ provide: PurchaseOrdersService, useValue: { removeLine } }],
  });
  const fixture = TestBed.createComponent(OrderLinesCard);
  fixture.componentRef.setInput('order', order);
  fixture.componentRef.setInput('shipped', shipped);
  fixture.componentRef.setInput('canWrite', canWrite);
  await fixture.whenStable();
  return { root: fixture.nativeElement as HTMLElement, removeLine };
}

function rowText(root: HTMLElement, sku: string): string {
  return (
    [...root.querySelectorAll('tr')].find((tr) => tr.textContent.includes(sku))?.textContent ?? ''
  );
}

describe('OrderLinesCard', () => {
  it('passée, dit commandé, en conteneur et reçu article par article', async () => {
    const { root } = await render(ORDER, SHIPPED);
    const cells = rowText(root, 'FS-A-M');
    expect(cells).toContain('80');
    expect(cells).toContain('30');
    expect(cells).toContain('12');
    expect(root.querySelectorAll('[data-reduce-line]')).toHaveLength(3);
    expect(root.querySelector('app-add-order-line')).toBeNull();
  });

  it('dit que l’expédié n’a pas pu être lu, plutôt que zéro', async () => {
    const { root } = await render(ORDER, null);
    expect(root.querySelector('[data-shipped-missing]')).not.toBeNull();
    expect(root.textContent).not.toContain('En conteneur');
  });

  it('au brouillon, une ligne en cartons se retire d’un seul bouton', async () => {
    const { root, removeLine } = await render(DRAFT, null);
    const buttons = root.querySelectorAll<HTMLButtonElement>('[data-remove-line]');
    expect(buttons).toHaveLength(2);
    buttons[0]?.click();
    expect(removeLine).toHaveBeenCalledWith('po_1', 'line_1');
  });

  it('soldée ou en lecture seule, ne montre aucun geste ni d’expédié faux', async () => {
    const closed = await render({ ...ORDER, status: 'closed' }, null);
    expect(closed.root.querySelector('[data-reduce-line]')).toBeNull();
    expect(closed.root.querySelector('[data-shipped-missing]')).toBeNull();
    const reader = await render(ORDER, SHIPPED, false);
    expect(reader.root.querySelector('[data-reduce-line]')).toBeNull();
  });
});
