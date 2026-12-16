import { TestBed } from '@angular/core/testing';
import type { FolieShopPurchaseOrderView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { DRAFT, ORDER } from '../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { OrderLinesCard } from './order-lines-card';

async function render(order: FolieShopPurchaseOrderView, canWrite = true) {
  TestBed.resetTestingModule();
  const removeLine = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [{ provide: PurchaseOrdersService, useValue: { removeLine } }],
  });
  const fixture = TestBed.createComponent(OrderLinesCard);
  fixture.componentRef.setInput('order', order);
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
  it('passée, dit commandé, expédié et reçu, article nommé', async () => {
    const { root } = await render(ORDER);
    const cells = rowText(root, 'FS-A-M');
    expect(cells).toContain('80');
    expect(cells).toContain('30');
    expect(cells).toContain('12');
    expect(cells).toContain('T-shirt Folie, M, Noir');
    expect(root.querySelectorAll('[data-reduce-line]')).toHaveLength(3);
    expect(root.querySelector('app-add-order-line')).toBeNull();
  });

  it('au brouillon, une ligne en cartons se retire d’un seul bouton', async () => {
    const { root, removeLine } = await render(DRAFT);
    const buttons = root.querySelectorAll<HTMLButtonElement>('[data-remove-line]');
    expect(buttons).toHaveLength(2);
    buttons[0]?.click();
    expect(removeLine).toHaveBeenCalledWith('po_1', 'line_1');
  });

  it('soldée ou en lecture seule, ne montre aucun geste ; l’expédié reste dit', async () => {
    const closed = await render({ ...ORDER, status: 'closed' });
    expect(closed.root.querySelector('[data-reduce-line]')).toBeNull();
    expect(closed.root.textContent).toContain('Expédié');
    const reader = await render(ORDER, false);
    expect(reader.root.querySelector('[data-reduce-line]')).toBeNull();
  });
});
