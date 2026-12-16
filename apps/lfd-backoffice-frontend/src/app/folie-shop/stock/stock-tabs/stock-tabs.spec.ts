import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { StockTabs } from './stock-tabs';

const ALL: readonly StaffPermission[] = ['folie_shop_stock:read', 'folie_shop_stock_value:read'];

async function at(url: string, granted = ALL) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: StockTabs }]),
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission) => granted.includes(permission) },
      },
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  await harness.fixture.whenStable();
  const root = harness.routeNativeElement;
  const links = [...(root?.querySelectorAll('a') ?? [])];
  return { harness, root, links };
}

describe('StockTabs', () => {
  it('ouvre le groupe de la page, et n’allume qu’une vue', async () => {
    const { root, links } = await at('/folie-shop/stock/transferts');
    expect(root?.querySelector('button[aria-current]')?.textContent).toContain('Mouvements');
    expect(links.map((link) => link.textContent.trim())).toEqual([
      'Réceptions',
      'Transferts',
      'Web',
      'Rangement',
      'Réassort',
    ]);
    expect(links.filter((link) => link.getAttribute('aria-current') === 'page')).toHaveLength(1);
  });

  it('choisir un groupe ouvre sa première vue', async () => {
    const { harness, root } = await at('/folie-shop/stock/rangement');
    root?.querySelector<HTMLButtonElement>('button:not([aria-current])')?.click();
    await harness.fixture.whenStable();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/folie-shop/stock/articles');
  });

  it('aucune adresse n’est préfixe d’une autre', async () => {
    const stock = await at('/folie-shop/stock/articles');
    TestBed.resetTestingModule();
    const moves = await at('/folie-shop/stock/web');
    TestBed.resetTestingModule();
    const kits = await at('/folie-shop/stock/kits');
    TestBed.resetTestingModule();
    const online = await at('/folie-shop/stock/precommandes');
    TestBed.resetTestingModule();
    const control = await at('/folie-shop/stock/ecarts');
    TestBed.resetTestingModule();
    const value = await at('/folie-shop/stock/valeur');
    const hrefs = [
      ...stock.links,
      ...moves.links,
      ...kits.links,
      ...online.links,
      ...control.links,
      ...value.links,
    ].map((link) => link.getAttribute('href') ?? '');
    expect(hrefs).toHaveLength(23);
    for (const href of hrefs) {
      expect(hrefs.filter((other) => other.startsWith(href))).toEqual([href]);
    }
  });

  it('sans le droit de la valeur, son groupe ne paraît pas', async () => {
    const { root, links } = await at('/folie-shop/stock/inventaires', ['folie_shop_stock:read']);
    expect(links.map((link) => link.textContent.trim())).toEqual([
      'Inventaires',
      'À compter',
      'Pertes',
      'Ventes',
      'Écarts',
    ]);
    expect(root?.textContent).not.toContain('Valeur');
  });

  it('qui ne tient que la valeur ne voit que son groupe', async () => {
    const { root, links } = await at('/folie-shop/stock/approbations', [
      'folie_shop_stock_value:read',
    ]);
    expect(links.map((link) => link.textContent.trim())).toEqual([
      'Ce qu’il vaut',
      'Période',
      'Approbations',
    ]);
    expect(root?.textContent).not.toContain('Mouvements');
  });
});
