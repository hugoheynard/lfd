import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { ShopGiftsView } from '@lfd/shop-contracts';
import type { ShopQuoteView } from '@lfd/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loyaltyDouble, provideLoyalty } from '../client-loyalty.fixture';
import { provideRecognised } from '../client-orders.fixture';
import { provideWorkspace, workspaceDouble } from '../client-workspace.fixture';
import { hydrateWith, TEST_CATALOGUE } from '../shop/shop-catalogue.fixture';
import { ShopCatalogue } from '../shop/shop-catalogue.store';
import { CIDER, provideGifts } from '../shop/shop-gifts.fixture';
import { CartGift } from './cart-gift.service';
import { quoteWithGifts, quoteWithSameArticleOffered } from './cart-gift.fixture';
import { CartStore } from './cart.store';
import { CartSummary } from './cart-summary/cart-summary';
import { ClientCart } from './client-cart.service';

const QUOTE = (request: { url: string }): boolean => request.url.includes('/shop/quote');

function boot(offers: ShopGiftsView = [CIDER]) {
  localStorage.clear();
  TestBed.resetTestingModule();
  const { double, provider } = provideGifts(offers);
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideWorkspace(workspaceDouble()),
      provideLoyalty(loyaltyDouble()),
      provideRecognised(),
      provider,
    ],
  });
  hydrateWith(TestBed.inject(ShopCatalogue), TEST_CATALOGUE);
  const cart = TestBed.inject(ClientCart);
  cart.setQuantity('VIE-001', 2);
  return {
    cart,
    double,
    gift: TestBed.inject(CartGift),
    http: TestBed.inject(HttpTestingController),
  };
}

function answer(http: HttpTestingController, view: ShopQuoteView): void {
  TestBed.tick();
  vi.advanceTimersByTime(1_000);
  TestBed.tick();
  http.match(QUOTE).at(-1)?.flush(view);
  TestBed.tick();
}

describe('CartGift — le cadeau du panier', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('vient du devis : sa quantité, le nom et l’image de l’offre', () => {
    const { gift, http } = boot();
    // Une offre annoncée ne suffit pas : sans devis, aucune ligne.
    expect(gift.line()).toBeNull();

    answer(http, quoteWithGifts(2, 2));

    expect(gift.line()).toMatchObject({ name: 'Cidre', quantity: 2, offerId: 'gift_cidre' });
    expect(gift.expected()).toEqual({
      expectedGiftOfferId: 'gift_cidre',
      expectedGiftQuantity: 2,
    });
  });

  it('n’entre ni dans le compte, ni dans les lignes, ni dans le panier gardé', () => {
    const { cart, http } = boot();
    answer(http, quoteWithGifts(2, 2));

    expect(cart.count()).toBe(2);
    expect(cart.lines().map((line) => line.product.sku)).toEqual(['VIE-001']);
    expect(Object.keys(TestBed.inject(CartStore).quantities())).toEqual(['VIE-001']);
  });

  it('le panier le montre en dernier, « Offert », sans quantité à régler ni corbeille', () => {
    const { http } = boot();
    const fixture = TestBed.createComponent(CartSummary);
    fixture.detectChanges();
    answer(http, quoteWithGifts(2, 2));
    fixture.detectChanges();

    const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.lines > li')];
    const offered = rows.at(-1);
    expect(rows).toHaveLength(2);
    expect(offered?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Cidre× 2Offert');
    expect(offered?.querySelector('img')?.getAttribute('src')).toContain('cidre.jpg');
    expect(offered?.querySelectorAll('button, input')).toHaveLength(0);
    expect(offered?.textContent).not.toContain('0,00');
  });

  it('le même article payé et offert : la ligne payée garde son total, le cadeau se dit une fois', () => {
    const { cart, gift, http } = boot([{ ...CIDER, item: { ...CIDER.item, sku: 'VIE-001' } }]);
    const fixture = TestBed.createComponent(CartSummary);
    fixture.detectChanges();
    answer(http, quoteWithSameArticleOffered(2, 3));
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const rows = [...host.querySelectorAll('.lines > li')];
    expect(rows).toHaveLength(2);
    // 2,80 € HT ou 2,96 € TTC selon l'affichage, jamais le 0 de la ligne offerte.
    expect(rows[0]?.textContent).toMatch(/2,(80|96)/u);
    expect(host.querySelectorAll('[data-gift-line]')).toHaveLength(1);
    expect(gift.line()?.quantity).toBe(3);
    expect(cart.count()).toBe(2);

    gift.exhausted();
    expect(gift.line()).toBeNull();
    expect(cart.totals().lines).toHaveLength(1);
  });

  it('une offre inconnue se relit une fois, et la ligne se montre sans son nom', () => {
    const { gift, http, double } = boot([]);
    answer(http, quoteWithGifts(2, 2));

    expect(gift.line()).toMatchObject({ name: 'Votre cadeau', quantity: 2, offerId: null });
    expect(gift.expected()).toEqual({});
    expect(double.refreshed).toBe(1);
  });

  it('épuisé : la ligne part tout de suite, même si le devis relu échoue', () => {
    const { gift, cart, http, double } = boot();
    answer(http, quoteWithGifts(2, 2));

    gift.exhausted();

    expect(gift.line()).toBeNull();
    expect(cart.totals().totalCents).toBe(296);
    expect(double.refreshed).toBe(1);

    TestBed.tick();
    vi.advanceTimersByTime(1_000);
    TestBed.tick();
    http.match(QUOTE).at(-1)?.flush({}, { status: 500, statusText: 'panne' });
    expect(cart.pricing()).toBe('failed');
    expect(gift.expected()).toEqual({});
  });
});
