import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { ReceiptsService } from '../data/receipts.service';
import { CorrectCountPanel } from './correct-count-panel';

async function render(sku: string | null) {
  const setCount = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: ReceiptsService, useValue: { setCount } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(CorrectCountPanel);
  fixture.componentRef.setInput('data', { receiptId: 'rcp_1', sku, good: 3, damaged: 0 });
  await fixture.whenStable();
  return { panel: fixture.componentInstance, setCount, close };
}

describe('CorrectCountPanel', () => {
  it('envoie le total, et rien tant que rien ne change', async () => {
    const { panel, setCount, close } = await render('FS-A-M');
    expect(panel.canSubmit()).toBe(false);
    panel.good.set(0);
    panel.damaged.set(2);
    await panel.submit();
    expect(setCount).toHaveBeenCalledWith('rcp_1', 'FS-A-M', { good: 0, damaged: 2 });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un code-barres scanné dans la quantité ne part pas', async () => {
    const { panel } = await render('FS-A-M');
    panel.good.set(3_760_123_456_789);
    expect(panel.canSubmit()).toBe(false);
  });

  it('un autre article : sa référence est demandée, en majuscules', async () => {
    const { panel, setCount } = await render(null);
    expect(panel.canSubmit()).toBe(false);
    panel.sku.set(' fs-x-l ');
    await panel.submit();
    expect(setCount).toHaveBeenCalledWith('rcp_1', 'FS-X-L', { good: 3, damaged: 0 });
  });
});
