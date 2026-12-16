import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopSupplierInvoiceView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../../stock/__tests__/settled';
import { panelsDouble } from '../../../stock/receiving/__tests__/receipt-fixture';
import { grant } from '../../__tests__/purchasing-fixture';
import type { ReasonPanelData } from '../../reason-panel/reason-panel';
import { INVOICE, SETTLED_INVOICE, VALUE_READ, VALUE_WRITE } from '../__tests__/invoice-fixture';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';
import { SupplierInvoicePage } from './supplier-invoice-page';

async function render(
  invoice: FolieShopSupplierInvoiceView,
  granted: readonly StaffPermission[] = VALUE_WRITE,
) {
  const api = {
    one: vi.fn(async () => invoice),
    validate: vi.fn(async (): Promise<void> => undefined),
    reverse: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
  };
  const panels = panelsDouble(true);
  const refused = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      panels.provider,
      { provide: NotifyService, useValue: { success: () => {}, error: () => {}, refused } },
      { provide: SupplierInvoicesService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(SupplierInvoicePage);
  fixture.componentRef.setInput('id', 'inv_1');
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { page: fixture.componentInstance, root, api, open: panels.open, refused };
}

const GESTURES =
  '[data-validate], [data-abandon], [data-reverse], [data-add-lines], [data-accept], [data-details]';

describe('SupplierInvoicePage', () => {
  it('un double clic ne valide qu’une fois, puis relit', async () => {
    const { page, api } = await render(SETTLED_INVOICE);
    await Promise.all([page.validate(), page.validate()]);
    expect(api.validate).toHaveBeenCalledExactlyOnceWith('inv_1');
    expect(api.one).toHaveBeenCalledTimes(2);
  });

  it('refusée, montre le refus du serveur et relit les écarts', async () => {
    const { page, api, refused } = await render(SETTLED_INVOICE);
    const error = new Error('des écarts à accepter');
    api.validate.mockRejectedValueOnce(error);
    await page.validate();
    expect(refused).toHaveBeenCalledWith(error, 'La facture n’a pas pu être validée.');
    expect(api.one).toHaveBeenCalledTimes(2);
  });

  it('validée, elle ne propose que de l’annuler, avec un motif', async () => {
    const { page, root, api, open } = await render({ ...SETTLED_INVOICE, status: 'validated' });
    expect(root.querySelector('[data-validate], [data-abandon], [data-add-lines]')).toBeNull();
    expect(root.querySelector('[data-reverse]')).not.toBeNull();
    await page.reverse();
    const data = open.mock.calls[0]?.[1].data as ReasonPanelData;
    expect(data.explanation).toContain('valeur du stock');
    await data.send('Saisie deux fois');
    expect(api.reverse).toHaveBeenCalledWith('inv_1', 'Saisie deux fois');
  });

  it('annulée, dit pourquoi, sans aucun geste', async () => {
    const { root } = await render({
      ...SETTLED_INVOICE,
      status: 'reversed',
      reversalReason: 'Saisie deux fois',
    });
    expect(root.querySelector('[data-reversed]')?.textContent).toContain('Saisie deux fois');
    expect(root.querySelector(GESTURES)).toBeNull();
  });

  it('en lecture seule, montre le rapprochement sans geste', async () => {
    const { root } = await render(INVOICE, VALUE_READ);
    expect(root.textContent).toContain('FS-A-M');
    expect(root.querySelector(GESTURES)).toBeNull();
  });
});
