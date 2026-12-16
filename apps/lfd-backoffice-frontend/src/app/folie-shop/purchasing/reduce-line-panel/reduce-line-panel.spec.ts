import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { TSHIRT } from '../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { ReduceLinePanel } from './reduce-line-panel';

async function render(shipped: number) {
  const reduceLine = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: PurchaseOrdersService, useValue: { reduceLine } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ReduceLinePanel);
  fixture.componentRef.setInput('data', {
    orderId: 'po_1',
    orderReference: 'PO-TEST-0001',
    lineId: 'line_1',
    item: { id: 'item_m', sku: 'FS-A-M', pieces: 80, shipped, received: 0, article: TSHIRT },
  });
  await fixture.whenStable();
  return {
    panel: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    reduceLine,
    close,
  };
}

describe('ReduceLinePanel', () => {
  it('envoie la quantité finale, zéro compris, jamais la même ni plus', async () => {
    const { panel, reduceLine, close } = await render(0);
    panel.pieces.set(80);
    expect(panel.canSubmit()).toBe(false);
    panel.pieces.set(0);
    await panel.submit();
    expect(reduceLine).toHaveBeenCalledWith('po_1', 'line_1', { sku: 'FS-A-M', pieces: 0 });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('dit combien de pièces sont déjà expédiées, et nomme l’article', async () => {
    const { root } = await render(30);
    expect(root.textContent).toContain('Au moins 30');
    expect(root.textContent).toContain('T-shirt Folie, M, Noir');
  });
});
