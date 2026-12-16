import { TestBed } from '@angular/core/testing';
import type { FolieShopAttachableItemView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { ReceiptsService } from '../data/receipts.service';
import { AttachItemPanel } from './attach-item-panel';

const ITEM: FolieShopAttachableItemView = {
  orderItemId: 'item_1',
  orderReference: 'PO-1',
  supplierName: 'Atelier Ningbo',
  currencyCode: 'USD',
  sku: 'FS-X-L',
  remaining: 0,
};

async function render(attachable: () => Promise<readonly FolieShopAttachableItemView[]>) {
  const attach = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: ReceiptsService, useValue: { attachable, attach } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(AttachItemPanel);
  fixture.componentRef.setInput('data', { receiptId: 'rcp_1', sku: 'FS-X-L' });
  await settled(fixture);
  return {
    panel: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    attach,
    close,
  };
}

describe('AttachItemPanel', () => {
  it('une seule commande possible est déjà choisie', async () => {
    const { panel, attach, close } = await render(async () => [ITEM]);
    expect(panel.orderItemId()).toBe('item_1');
    await panel.submit();
    expect(attach).toHaveBeenCalledWith('rcp_1', 'FS-X-L', 'item_1');
    expect(close).toHaveBeenCalledWith(true);
  });

  it('entre deux commandes, ne choisit pas à la place de la personne', async () => {
    const { panel } = await render(async () => [ITEM, { ...ITEM, orderItemId: 'item_2' }]);
    expect(panel.orderItemId()).toBeNull();
  });

  it('sans commande possible, renvoie au hors commande', async () => {
    const { root } = await render(async () => []);
    expect(root.textContent).toContain('hors commande');
  });
});
