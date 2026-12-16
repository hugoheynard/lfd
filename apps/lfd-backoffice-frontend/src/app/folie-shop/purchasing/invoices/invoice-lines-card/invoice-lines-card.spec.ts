import { TestBed } from '@angular/core/testing';
import type { FolieShopSupplierInvoiceView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { panelsDouble } from '../../../stock/receiving/__tests__/receipt-fixture';
import { INVOICE } from '../__tests__/invoice-fixture';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';
import { InvoiceLinesCard } from './invoice-lines-card';

async function render(editable: boolean, invoice: FolieShopSupplierInvoiceView = INVOICE) {
  const removeLine = vi.fn(async () => undefined);
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({
    providers: [
      panels.provider,
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: SupplierInvoicesService, useValue: { removeLine } },
    ],
  });
  const fixture = TestBed.createComponent(InvoiceLinesCard);
  fixture.componentRef.setInput('invoice', invoice);
  fixture.componentRef.setInput('editable', editable);
  fixture.componentRef.setInput('canAdd', true);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { card: fixture.componentInstance, root, removeLine, open: panels.open, changed };
}

describe('InvoiceLinesCard', () => {
  it('met en face commandé, reçu, facturé et les deux prix', async () => {
    const { root } = await render(false);
    const row = root.querySelector('tbody tr')?.textContent ?? '';
    for (const cell of ['T-shirt Folie, M, Noir', '68', '80', '4,50', '4,90', '392,00']) {
      expect(row).toContain(cell);
    }
    expect(root.querySelector('button')).toBeNull();
  });

  it('signale le reçu que la facture oublie, et le propose avec ses pièces', async () => {
    const { card, root, open, changed } = await render(true);
    expect(root.querySelector('[data-uninvoiced]')?.textContent).toContain('FS-CAP');
    const [missing] = INVOICE.receivedNotInvoiced;
    if (missing === undefined) {
      throw new Error('fixture');
    }
    await card.bill(missing);
    expect(open.mock.calls[0]?.[1].data).toMatchObject({
      orderItemId: 'item_c',
      pieces: 30,
      unitPriceMinor: null,
    });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('retire une ligne, puis demande la relecture', async () => {
    const { root, removeLine, changed } = await render(true);
    root.querySelector<HTMLButtonElement>('[data-remove-line]')?.click();
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(removeLine).toHaveBeenCalledWith('inv_1', 'item_m');
  });
});
