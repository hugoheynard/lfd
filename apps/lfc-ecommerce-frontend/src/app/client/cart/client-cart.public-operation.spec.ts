import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { ShopCatalogueView } from '@lfd/contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import { provideRecognised } from '../client-orders.fixture';
import { provideWorkspace, workspaceDouble } from '../client-workspace.fixture';
import { OrderOpeningStore } from '../shop/order-opening.store';
import { hydrateWith, TEST_CATALOGUE } from '../shop/shop-catalogue.fixture';
import { ShopCatalogue } from '../shop/shop-catalogue.store';
import { CartStore } from './cart.store';
import { ClientCart } from './client-cart.service';
import { ShopQuote } from './shop-quote.service';

const CROISSANT = 'VIE-001';
const SOLD = 'PAI-001';

/** Ce que le serveur sert, clé posée : l'opération et ses articles, aucun rayon. */
const NARROWED: ShopCatalogueView = {
  shelves: [],
  items: TEST_CATALOGUE.items.filter((item) => item.sku === SOLD),
  operations: [],
};

/**
 * Une opération seule pour les particuliers (G4) : un panier commencé avant
 * est intact après — ni montré, ni compté, ni commandé entre-temps.
 */
describe('ClientCart, une opération montrée seule', () => {
  function boot(key: string | null): ClientCart {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideWorkspace(workspaceDouble()),
        provideRecognised(),
      ],
    });
    const store = TestBed.inject(CartStore);
    store.setQuantity(CROISSANT, 3, undefined, 'piece');
    store.setQuantity(SOLD, 2, undefined, 'piece');
    if (key !== null) {
      TestBed.inject(OrderOpeningStore).receive({
        ordersOpenToB2b: true,
        ordersOpenToB2c: true,
        b2cOperationKey: key,
      });
    }
    return TestBed.inject(ClientCart);
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('garde les autres lignes sans les montrer ni les compter', () => {
    const cart = boot('galette-2027');
    hydrateWith(TestBed.inject(ShopCatalogue), NARROWED);
    TestBed.tick();

    expect(cart.lines().map((line) => line.product.sku)).toEqual([SOLD]);
    expect(cart.count()).toBe(2);
    expect(TestBed.inject(CartStore).quantityOf(CROISSANT)).toBe(3);

    hydrateWith(TestBed.inject(ShopCatalogue), TEST_CATALOGUE);
    expect(cart.count()).toBe(5);
  });

  it('les garde aussi quand le réglage n’a pas été lu', () => {
    boot(null);
    hydrateWith(TestBed.inject(ShopCatalogue), NARROWED);
    TestBed.tick();

    expect(TestBed.inject(CartStore).quantityOf(CROISSANT)).toBe(3);
  });

  it('après la commande, ne vide que ce qui a été commandé', () => {
    const cart = boot('galette-2027');
    hydrateWith(TestBed.inject(ShopCatalogue), NARROWED);
    TestBed.tick();

    cart.clear();

    expect(cart.isEmpty()).toBe(true);
    expect(TestBed.inject(CartStore).quantities()).toEqual({ [CROISSANT]: 3 });
  });

  it('un vidage demandé avant le catalogue l’attend', () => {
    const cart = boot('galette-2027');
    cart.clear();
    expect(TestBed.inject(CartStore).quantityOf(SOLD)).toBe(2);

    hydrateWith(TestBed.inject(ShopCatalogue), NARROWED);
    TestBed.tick();

    expect(TestBed.inject(CartStore).quantities()).toEqual({ [CROISSANT]: 3 });
  });

  it('le devis ne chiffre que l’opération', async () => {
    boot('galette-2027');
    TestBed.inject(ShopQuote);
    hydrateWith(TestBed.inject(ShopCatalogue), NARROWED);
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 400));

    const asked = TestBed.inject(HttpTestingController).match((r) => r.url.includes('/shop/quote'));
    const body = asked.at(-1)?.request.body as { lines: { sku: string }[] };
    expect(body.lines.map((line) => line.sku)).toEqual([SOLD]);
  });
});
