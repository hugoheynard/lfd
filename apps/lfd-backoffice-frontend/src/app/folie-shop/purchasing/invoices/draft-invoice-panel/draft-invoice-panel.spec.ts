import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { httpRefusal } from '../../../stock/transfers/__tests__/http-refusal';
import { CURRENCIES, SUPPLIER } from '../../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import { SuppliersService } from '../../data/suppliers.service';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';
import { DraftInvoicePanel } from './draft-invoice-panel';

async function render() {
  const draft = vi.fn(async (_payload: unknown, _key: string) => ({ id: 'inv_new' }));
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: SupplierInvoicesService, useValue: { draft } },
      { provide: SuppliersService, useValue: { list: async () => [SUPPLIER] } },
      { provide: PurchasingReferencesService, useValue: { currencies: async () => CURRENCIES } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(DraftInvoicePanel);
  await settled(fixture);
  const panel = fixture.componentInstance;
  panel.chooseSupplier('sup_1');
  panel.number.set(' F-2020-12 ');
  panel.issuedOn.set('2020-03-01');
  return { fixture, panel, root: fixture.nativeElement as HTMLElement, draft, close };
}

describe('DraftInvoicePanel', () => {
  it('propose la devise du fournisseur, et un double clic ne saisit qu’une facture', async () => {
    const { panel, draft, close } = await render();
    await Promise.all([panel.submit(), panel.submit()]);
    expect(draft).toHaveBeenCalledExactlyOnceWith(
      {
        supplierId: 'sup_1',
        number: 'F-2020-12',
        issuedOn: '2020-03-01',
        currencyCode: 'USD',
      },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledWith('inv_new');
  });

  it('un refus reste sous les yeux ; un réessai garde sa clé, une autre saisie non', async () => {
    const { fixture, panel, root, draft } = await render();
    draft.mockRejectedValue(httpRefusal('La facture « F-2020-12 » est déjà saisie.'));
    await panel.submit();
    await panel.submit();
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('est déjà saisie');
    panel.number.set('F-2020-13');
    await panel.submit();
    const keys = draft.mock.calls.map(([, key]) => key);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});
