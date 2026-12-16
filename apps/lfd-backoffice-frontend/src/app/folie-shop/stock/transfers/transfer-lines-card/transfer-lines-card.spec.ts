import { TestBed } from '@angular/core/testing';
import type { FolieShopTransferView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { AT_WAREHOUSE } from '../../__tests__/stock-fixture';
import { StockLevelsService } from '../../data/stock-levels.service';
import { deskDouble, DRAFT, PREPARED } from '../__tests__/transfer-fixture';
import { TransfersService } from '../data/transfers.service';
import { TransferLinesCard } from './transfer-lines-card';

async function render(transfer: FolieShopTransferView, editable = true) {
  const { desk, provider } = deskDouble(transfer);
  const api = { setLine: vi.fn(async () => undefined), removeLine: vi.fn(async () => undefined) };
  const at = vi.fn(async () => [{ ...AT_WAREHOUSE, sku: 'FS-A-M', available: 3 }]);
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: TransfersService, useValue: api },
      { provide: StockLevelsService, useValue: { at } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(TransferLinesCard);
  fixture.componentRef.setInput('transfer', transfer);
  fixture.componentRef.setInput('editable', editable);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, desk, api, at };
}

describe('TransferLinesCard', () => {
  it('signale ce que l’origine ne peut pas donner, et pose une quantité', async () => {
    const { card, root, desk, api } = await render(DRAFT);
    expect(root.querySelector('[data-short]')?.textContent).toContain('3, il en manque');
    expect(card.canSave()).toBe(false);
    card.sku.set('FS-A-M');
    card.quantity.set(3);
    await card.save();
    expect(api.setLine).toHaveBeenCalledWith('trf_1', 'FS-A-M', 3);
    expect(desk.refresh).toHaveBeenCalled();
    expect(card.sku()).toBeNull();
  });

  it('rouvert, dit que ce qui est pris n’est plus réservé', async () => {
    const { root } = await render({ ...PREPARED, status: 'draft' });
    const text = root.querySelector('[data-reopened]')?.textContent;
    expect(text).toContain('5 pièces');
    expect(text).toContain('n’est plus réservé');
  });

  it('annulé, rappelle de remettre les pièces, sans aucun geste ni appel', async () => {
    const { root, at } = await render({ ...PREPARED, status: 'cancelled' }, false);
    expect(root.querySelector('[data-put-back]')?.textContent).toContain('5 pièces');
    expect(root.querySelector('button')).toBeNull();
    expect(at).not.toHaveBeenCalled();
  });
});
