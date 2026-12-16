import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { CURRENCIES, SUPPLIER } from '../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../data/purchasing-references.service';
import { SuppliersService } from '../data/suppliers.service';
import { SupplierPanel } from './supplier-panel';

async function render() {
  const declare = vi.fn(async (_details: unknown, _key: string) => ({ id: 'sup_new' }));
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: SuppliersService, useValue: { declare } },
      { provide: PurchasingReferencesService, useValue: { currencies: async () => CURRENCIES } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(SupplierPanel);
  await fixture.whenStable();
  return { fixture, panel: fixture.componentInstance, declare, close };
}

describe('SupplierPanel', () => {
  it('un double clic ne crée qu’un fournisseur', async () => {
    const { panel, declare, close } = await render();
    await Promise.all([panel.declare(SUPPLIER), panel.declare(SUPPLIER)]);
    expect(declare).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledExactlyOnceWith('sup_new');
  });

  it('montre le refus dans ses mots, reste ouvert, et renvoie la même clé', async () => {
    const { fixture, panel, declare, close } = await render();
    declare.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { code: 'x', message: 'Un fournisseur en service s’appelle déjà ainsi.' },
      }),
    );
    await panel.declare(SUPPLIER);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('s’appelle déjà ainsi');
    expect(close).not.toHaveBeenCalled();
    await panel.declare(SUPPLIER);
    const [first, second] = declare.mock.calls;
    expect(first?.[1]).toBe(second?.[1]);
  });
});
