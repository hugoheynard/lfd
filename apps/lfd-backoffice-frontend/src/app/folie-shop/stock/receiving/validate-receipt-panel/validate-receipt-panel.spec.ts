import { TestBed } from '@angular/core/testing';
import type { FolieShopReceiptView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { READY } from '../__tests__/receipt-fixture';
import { ReceiptsService } from '../data/receipts.service';
import { ValidateReceiptPanel } from './validate-receipt-panel';

async function render(one: () => Promise<FolieShopReceiptView>) {
  const validate = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: ReceiptsService, useValue: { one, validate } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ValidateReceiptPanel);
  fixture.componentRef.setInput('data', { receipt: READY });
  await fixture.whenStable();
  return {
    fixture,
    panel: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    validate,
    close,
  };
}

describe('ValidateReceiptPanel', () => {
  it('montre les écarts, puis valide', async () => {
    const { panel, root, validate, close } = await render(async () => READY);
    expect(root.textContent).toContain('FS-A-M');
    expect(root.textContent).toContain('Il manque 3 pièces');
    await panel.submit();
    expect(validate).toHaveBeenCalledWith('rcp_1');
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un compté changé entre-temps ne part pas : il se relit, puis se confirme', async () => {
    const changed = {
      ...READY,
      lines: READY.lines.map((row) => (row.id === 'l2' ? { ...row, good: 4, gap: 0 } : row)),
    };
    const { fixture, panel, root, validate } = await render(async () => changed);
    await panel.submit();
    await fixture.whenStable();
    expect(validate).not.toHaveBeenCalled();
    expect(root.querySelector('[data-changed]')).not.toBeNull();
    await panel.submit();
    expect(validate).toHaveBeenCalledOnce();
  });
});
