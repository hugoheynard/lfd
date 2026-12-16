import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieShopListedStatus, FolieShopSupplierView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../stock/__tests__/settled';
import { grant, READ, SUPPLIER, WRITE } from '../__tests__/purchasing-fixture';
import { SuppliersService } from '../data/suppliers.service';
import { SuppliersPage } from './suppliers-page';

type List = (status: FolieShopListedStatus) => Promise<readonly FolieShopSupplierView[]>;

async function render(granted = READ, list: List = async () => [SUPPLIER]) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: SuppliersService, useValue: { list } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SuppliersPage);
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    navigate,
  };
}

describe('SuppliersPage', () => {
  it('liste le pays en clair et le délai total', async () => {
    const { root } = await render();
    expect(root.textContent).toContain('Chine (CN)');
    expect(root.textContent).toContain('75 j');
  });

  it('ne propose d’en créer un qu’à qui peut écrire', async () => {
    expect((await render(READ)).root.querySelector('[data-new-supplier]')).toBeNull();
    expect((await render(WRITE)).root.querySelector('[data-new-supplier]')).not.toBeNull();
  });

  it('garde l’onglet choisi quand l’autre répond en retard', async () => {
    let answerActive: (rows: readonly FolieShopSupplierView[]) => void = () => undefined;
    const { fixture, page, root } = await render(READ, (status) =>
      status === 'active'
        ? new Promise((resolve) => (answerActive = resolve))
        : Promise.resolve([{ ...SUPPLIER, id: 'old', name: 'Ancien atelier' }]),
    );
    page.tab.set('archived');
    await settled(fixture);
    answerActive([SUPPLIER]);
    await settled(fixture);
    expect(root.textContent).toContain('Ancien atelier');
    expect(root.textContent).not.toContain('Atelier Ningbo');
  });

  it('dit l’échec, jamais « aucun fournisseur »', async () => {
    const { root } = await render(READ, () => Promise.reject(new Error('hors ligne')));
    expect(root.textContent).toContain('Impossible de charger les fournisseurs');
    expect(root.textContent).not.toContain('Aucun fournisseur');
  });
});
