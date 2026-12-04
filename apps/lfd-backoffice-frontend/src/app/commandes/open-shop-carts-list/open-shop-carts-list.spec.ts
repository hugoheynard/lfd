import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { AdminOpenShopCartView } from '@lfd/contracts';
import { describe, expect, it, vi } from 'vitest';

import { OpenShopCartsService } from '../open-shop-carts.service';
import { cartSummary, savedAgo } from '../open-shop-cart-words';
import { OpenShopCartsList } from './open-shop-carts-list';

const MINUTE_MS = 60_000;

const CART: AdminOpenShopCartView = {
  cartId: 'cart_1',
  companyId: 'cmp_1',
  companyName: 'Café des Halles',
  companyReference: 'C-ABC123',
  personName: 'Léa Martin',
  lines: [
    { sku: 'QUI-01', name: 'Quiche lorraine', quantity: 5 },
    { sku: 'TAR-02', name: null, quantity: 2 },
    { sku: 'PAI-03', name: 'Pain de campagne', quantity: 1 },
  ],
  lineCount: 3,
  savedAt: new Date(Date.now() - 5 * MINUTE_MS).toISOString(),
};

async function mount(list: () => Promise<readonly AdminOpenShopCartView[]>): Promise<{
  host: HTMLElement;
  navigate: ReturnType<typeof vi.spyOn>;
}> {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: OpenShopCartsService, useValue: { list } }],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(OpenShopCartsList);
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return { host: fixture.nativeElement as HTMLElement, navigate };
}

describe('OpenShopCartsList — l’onglet « Paniers en cours » des commandes', () => {
  it('nomme la société, sa référence, qui compose, le contenu et depuis quand', async () => {
    const { host } = await mount(() => Promise.resolve([CART]));
    const text = host.textContent ?? '';
    expect(text).toContain('Café des Halles');
    expect(text).toContain('C-ABC123');
    expect(text).toContain('Léa Martin');
    expect(text).toContain('5 × Quiche lorraine, 2 × TAR-02 et 1 autre');
    expect(text).toContain('il y a 5 min');
  });

  it('la société mène à sa fiche client', async () => {
    const { host, navigate } = await mount(() => Promise.resolve([CART]));
    host
      .querySelector<HTMLElement>('[data-company="cmp_1"] a, [data-company="cmp_1"] button')
      ?.click();
    expect(navigate).toHaveBeenCalledWith(['/comptes-clients', 'cmp_1', 'dashboard']);
  });

  it('sans panier, le dit', async () => {
    const { host } = await mount(() => Promise.resolve([]));
    expect(host.textContent).toContain('Aucun panier en cours');
  });

  it('un échec de lecture ne se fait pas passer pour une liste vide', async () => {
    const { host } = await mount(() => Promise.reject(new Error('503')));
    expect(host.textContent).toContain('Impossible de charger les paniers en cours');
    expect(host.textContent).not.toContain('Aucun panier en cours');
  });
});

describe('les mots d’un panier en cours', () => {
  it('un résumé court ne compte pas de reste', () => {
    expect(cartSummary({ ...CART, lines: CART.lines.slice(0, 1) })).toBe('5 × Quiche lorraine');
  });

  it('dit le temps écoulé en minutes, heures puis jours', () => {
    const now = Date.parse('2030-01-10T12:00:00Z');
    expect(savedAgo('2030-01-10T11:59:40Z', now)).toBe("à l'instant");
    expect(savedAgo('2030-01-10T09:00:00Z', now)).toBe('il y a 3 h');
    expect(savedAgo('2030-01-08T12:00:00Z', now)).toBe('il y a 2 j');
  });
});
