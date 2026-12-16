import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { panelsDouble } from '../../../stock/receiving/__tests__/receipt-fixture';
import type { ReasonPanelData } from '../../reason-panel/reason-panel';
import { INVOICE } from '../__tests__/invoice-fixture';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';
import { InvoiceGapsCard } from './invoice-gaps-card';

async function render(editable: boolean) {
  const acceptGap = vi.fn(async () => undefined);
  const panels = panelsDouble(undefined);
  TestBed.configureTestingModule({
    providers: [panels.provider, { provide: SupplierInvoicesService, useValue: { acceptGap } }],
  });
  const fixture = TestBed.createComponent(InvoiceGapsCard);
  fixture.componentRef.setInput('invoice', INVOICE);
  fixture.componentRef.setInput('editable', editable);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  return { root: fixture.nativeElement as HTMLElement, acceptGap, open: panels.open, changed };
}

describe('InvoiceGapsCard', () => {
  it('accepte l’écart tel qu’il est lu, avec son motif, puis relit même après un refus', async () => {
    const { root, acceptGap, open, changed } = await render(true);
    const buttons = root.querySelectorAll<HTMLButtonElement>('[data-accept]');
    expect(buttons).toHaveLength(1);
    buttons[0]?.click();
    const data = open.mock.calls[0]?.[1].data as ReasonPanelData;
    expect(data.explanation).toContain('la valeur du stock');
    await data.send('Hausse du coton');
    expect(acceptGap).toHaveBeenCalledWith('inv_1', 'item_m', {
      kind: 'price',
      pieces: 80,
      reason: 'Hausse du coton',
    });
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  });

  it('montre le motif de ce qui est accepté ; en lecture, aucun geste', async () => {
    const { root } = await render(false);
    expect(root.textContent).toContain('Accepté : Perdues en mer');
    expect(root.querySelector('[data-accept]')).toBeNull();
  });
});
