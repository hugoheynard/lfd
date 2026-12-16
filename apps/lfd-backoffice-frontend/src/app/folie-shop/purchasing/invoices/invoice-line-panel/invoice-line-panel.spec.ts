import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { INVOICE } from '../__tests__/invoice-fixture';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';
import { InvoiceLinePanel, type InvoiceLinePanelData } from './invoice-line-panel';

async function render(data: Partial<InvoiceLinePanelData> = {}) {
  const setLine = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: SupplierInvoicesService, useValue: { setLine } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(InvoiceLinePanel);
  fixture.componentRef.setInput('data', {
    invoice: INVOICE,
    orderItemId: 'item_m',
    title: 'FS-A-M, commande PO-TEST-0001',
    pieces: 80,
    unitPriceMinor: 490,
    orderedUnitPriceMinor: 450,
    hasAccepted: false,
    ...data,
  });
  await fixture.whenStable();
  return {
    panel: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    setLine,
    close,
  };
}

describe('InvoiceLinePanel', () => {
  it('envoie un prix en unité mineure entière', async () => {
    const { panel, setLine, close } = await render();
    expect(panel.price()).toBe('4,90');
    panel.price.set('4,5');
    panel.pieces.set(70);
    await Promise.all([panel.submit(), panel.submit()]);
    expect(setLine).toHaveBeenCalledExactlyOnceWith('inv_1', 'item_m', {
      pieces: 70,
      unitPriceMinor: 450,
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('refuse plus fin que la devise, et zéro pièce', async () => {
    const { panel } = await render();
    panel.price.set('4,901');
    expect(panel.canSubmit()).toBe(false);
    panel.price.set('4,90');
    panel.pieces.set(0);
    expect(panel.canSubmit()).toBe(false);
  });

  it('prévient que changer la ligne oublie l’écart accepté', async () => {
    const { root } = await render({ hasAccepted: true });
    expect(root.querySelector('[data-accepted-lost]')).not.toBeNull();
  });
});
