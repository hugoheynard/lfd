import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopReplenishmentRouteView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { LINE, TO_SHOP, TO_WEB } from '../__tests__/replenishment-fixture';
import { ReplenishmentRouteCard } from './replenishment-route-card';

async function render(route: FolieShopReplenishmentRouteView, editable = true) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(ReplenishmentRouteCard);
  fixture.componentRef.setInput('route', route);
  fixture.componentRef.setInput('editable', editable);
  const drafted = vi.fn();
  fixture.componentInstance.drafted.subscribe(drafted);
  await fixture.whenStable();
  return { root: fixture.nativeElement as HTMLElement, drafted };
}

describe('ReplenishmentRouteCard', () => {
  it('dit combien envoyer, et pourquoi', async () => {
    const { root, drafted } = await render({
      ...TO_SHOP,
      lines: [LINE, { ...LINE, sku: 'FS-B', quantity: 1, incoming: 0, drafted: 3 }],
    });
    expect(root.textContent).toContain('8 pièces pour remonter vers la cible');
    expect(root.textContent).toContain('2 en route');
    expect(root.textContent).toContain('3 en préparation');
    root.querySelector<HTMLButtonElement>('[data-draft]')?.click();
    expect(drafted).toHaveBeenCalledOnce();
  });

  it('vers l’en-ligne hébergé, mène à l’allocation, jamais à un transfert', async () => {
    const { root } = await render(TO_WEB);
    expect(root.querySelector('[data-draft]')).toBeNull();
    expect(root.querySelector('[data-allocate]')?.getAttribute('href')).toBe(
      '/folie-shop/stock/web?reassort=loc_o',
    );
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render(TO_SHOP, false);
    expect(root.querySelector('[data-draft], [data-allocate]')).toBeNull();
  });
});
