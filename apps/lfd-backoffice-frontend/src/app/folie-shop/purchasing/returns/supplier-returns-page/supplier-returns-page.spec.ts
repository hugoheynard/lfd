import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopSupplierReturnStatus } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { grant, READ, WRITE } from '../../__tests__/purchasing-fixture';
import { RETURN } from '../__tests__/return-fixture';
import { SupplierReturnsService } from '../data/supplier-returns.service';
import { SupplierReturnsPage } from './supplier-returns-page';

async function render(granted = READ, fails = false) {
  TestBed.resetTestingModule();
  const list = vi.fn(async (status: FolieShopSupplierReturnStatus) => {
    if (fails) {
      throw new Error('hors ligne');
    }
    return status === 'settled' ? [{ ...RETURN, status, outcome: 'refused' as const }] : [];
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: SupplierReturnsService, useValue: { list } },
    ],
  });
  const fixture = TestBed.createComponent(SupplierReturnsPage);
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    list,
  };
}

describe('SupplierReturnsPage', () => {
  it('filtre par état, et dit la réponse d’un retour soldé', async () => {
    const { fixture, page, root, list } = await render();
    expect(root.textContent).toContain('Aucun retour à expédier');
    page.tab.set('settled');
    await settled(fixture);
    expect(list.mock.calls).toEqual([['draft'], ['settled']]);
    expect(root.textContent).toContain('RF-2020-3');
    expect(root.textContent).toContain('Refusé');
  });

  it('ne propose d’en commencer un qu’à qui peut écrire', async () => {
    expect((await render(READ)).root.querySelector('[data-new-return]')).toBeNull();
    expect((await render(WRITE)).root.querySelector('[data-new-return]')).not.toBeNull();
  });

  it('dit l’échec, jamais « aucun retour »', async () => {
    const { root } = await render(READ, true);
    expect(root.textContent).toContain('Impossible de charger les retours');
    expect(root.textContent).not.toContain('Aucun retour');
  });
});
