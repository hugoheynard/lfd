import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { grant, READ } from '../__tests__/purchasing-fixture';
import { PurchasingTabs } from './purchasing-tabs';

const ALL: readonly StaffPermission[] = [...READ, 'folie_shop_stock_value:read'];

async function at(url: string, granted: readonly StaffPermission[] = ALL) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([{ path: '**', component: PurchasingTabs }]), grant(granted)],
  });
  const harness = await RouterTestingHarness.create(url);
  await harness.fixture.whenStable();
  const root = harness.routeNativeElement;
  const links = [...(root?.querySelectorAll('a') ?? [])];
  return {
    harness,
    root,
    links,
    labels: links.map((link) => link.textContent.trim()),
    hrefs: links.map((link) => link.getAttribute('href') ?? ''),
  };
}

describe('PurchasingTabs', () => {
  it('ouvre le groupe de la page, détail compris, et n’allume qu’une vue', async () => {
    const { root, labels, links } = await at('/folie-shop/achats/saisons/sea_1');
    expect(root?.querySelector('button[aria-current]')?.textContent).toContain('Planifier');
    expect(labels).toEqual(['Propositions', 'Saisons', 'Budget', 'Prévisions', 'Réglages']);
    expect(links.filter((link) => link.hasAttribute('aria-current'))).toHaveLength(1);
  });

  it('choisir un groupe ouvre sa première vue', async () => {
    const { harness, root } = await at('/folie-shop/achats/reglages');
    root?.querySelector<HTMLButtonElement>('button:not([aria-current])')?.click();
    await harness.fixture.whenStable();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/folie-shop/achats/commandes');
  });

  it('aucune adresse n’est préfixe d’une autre', async () => {
    const order = await at('/folie-shop/achats/commandes');
    const plan = await at('/folie-shop/achats/budget');
    const hrefs = [...order.hrefs, ...plan.hrefs];
    expect(hrefs).toHaveLength(10);
    for (const href of hrefs) {
      expect(hrefs.filter((other) => other.startsWith(href))).toEqual([href]);
    }
  });

  it('sans le droit de la valeur, ni factures ni budget', async () => {
    expect((await at('/folie-shop/achats/commandes', READ)).labels).not.toContain('Factures');
    expect((await at('/folie-shop/achats/saisons', READ)).labels).not.toContain('Budget');
  });

  it('qui ne tient que la valeur ne voit que les factures', async () => {
    const { root, labels } = await at('/folie-shop/achats/factures', [
      'folie_shop_stock_value:read',
    ]);
    expect(labels).toEqual(['Factures']);
    expect(root?.textContent).not.toContain('Planifier');
  });
});
