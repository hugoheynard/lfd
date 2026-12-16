import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopSupplierView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { settled } from '../../stock/__tests__/settled';
import { CURRENCIES, grant, READ, SUPPLIER, WRITE } from '../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../data/purchasing-references.service';
import { SuppliersService } from '../data/suppliers.service';
import { SupplierPage } from './supplier-page';

async function render(shown: FolieShopSupplierView, granted = WRITE) {
  const refused = vi.fn();
  const api = {
    one: vi.fn(async () => shown),
    packs: vi.fn(async () => []),
    archive: vi.fn(async () => undefined),
    restore: vi.fn(async () => undefined),
    change: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: NotifyService, useValue: { success: () => {}, error: () => {}, refused } },
      { provide: SuppliersService, useValue: api },
      { provide: PurchasingReferencesService, useValue: { currencies: async () => CURRENCIES } },
    ],
  });
  const fixture = TestBed.createComponent(SupplierPage);
  fixture.componentRef.setInput('id', shown.id);
  await settled(fixture);
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    refused,
  };
}

describe('SupplierPage', () => {
  it('en lecture seule, montre l’identité sans formulaire ni geste', async () => {
    const { root } = await render(SUPPLIER, READ);
    expect(root.textContent).toContain('Chine (CN)');
    expect(root.querySelector('app-supplier-form')).toBeNull();
    expect(root.querySelector('[data-archive]')).toBeNull();
  });

  it('archivé, ne propose que de le rouvrir', async () => {
    const { root, api } = await render({ ...SUPPLIER, status: 'archived' });
    expect(root.querySelector('app-supplier-form')).toBeNull();
    expect(root.querySelector('[data-archive]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-restore]')?.click();
    expect(api.restore).toHaveBeenCalledWith('sup_1');
  });

  it('refusé à l’archivage, montre le refus et ne relit pas', async () => {
    const { page, api, refused } = await render(SUPPLIER);
    const error = new Error('commandes ouvertes');
    api.archive.mockRejectedValueOnce(error);
    await page.archive();
    expect(refused).toHaveBeenCalledWith(error, 'Le fournisseur n’a pas pu être archivé.');
    expect(api.one).toHaveBeenCalledTimes(1);
  });
});
