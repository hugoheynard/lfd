import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  FolieShopSupplierInvoiceStatus,
  FolieShopSupplierInvoiceSummaryView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { grant } from '../../__tests__/purchasing-fixture';
import { VALUE_READ, VALUE_WRITE } from '../__tests__/invoice-fixture';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';
import { SupplierInvoicesPage } from './supplier-invoices-page';

function row(id: string, supplierName: string): FolieShopSupplierInvoiceSummaryView {
  return {
    id,
    supplierId: `sup_${supplierName}`,
    supplierName,
    number: `F-${id}`,
    issuedOn: '2020-03-01',
    currencyCode: 'USD',
    status: 'draft',
    pieces: 80,
    totalMinor: 39_200,
  };
}

async function render(granted: readonly StaffPermission[] = VALUE_WRITE, fails = false) {
  const list = vi.fn(async (status: FolieShopSupplierInvoiceStatus) => {
    if (fails) {
      throw new Error('hors ligne');
    }
    return status === 'draft' ? [row('1', 'Ningbo'), row('2', 'Porto')] : [];
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: SupplierInvoicesService, useValue: { list } },
    ],
  });
  const fixture = TestBed.createComponent(SupplierInvoicesPage);
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    list,
  };
}

describe('SupplierInvoicesPage', () => {
  it('filtre par fournisseur, puis par état sans garder un filtre qui n’y est plus', async () => {
    const { fixture, page, root, list } = await render();
    page.supplierId.set('sup_Porto');
    await settled(fixture);
    expect(root.textContent).toContain('F-2');
    expect(root.textContent).not.toContain('F-1');
    page.tab.set('validated');
    await settled(fixture);
    expect(list.mock.calls).toEqual([['draft'], ['validated']]);
    expect(root.textContent).toContain('Aucune facture validée');
  });

  it('sans le droit des achats, dit ce qui manque pour saisir', async () => {
    const { root } = await render(['folie_shop_stock_value:read', 'folie_shop_stock_value:write']);
    expect(root.querySelector('[data-new-invoice]')).toBeNull();
    expect(root.querySelector('[data-draft-held]')?.textContent).toContain('Folie Shop — Achats');
  });

  it('en lecture, ni bouton ni reproche', async () => {
    const { root } = await render(VALUE_READ);
    expect(root.querySelector('[data-new-invoice], [data-draft-held]')).toBeNull();
  });

  it('dit l’échec, jamais « aucune facture »', async () => {
    const { root } = await render(VALUE_READ, true);
    expect(root.textContent).toContain('Impossible de charger les factures');
    expect(root.textContent).not.toContain('Aucune facture');
  });
});
