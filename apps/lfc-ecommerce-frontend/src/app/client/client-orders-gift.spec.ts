import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  ORDER_GIFT_EXHAUSTED,
  type PlaceOrderPayload,
  type PlaceShopOrderPayload,
} from '@lfd/contracts';
import { describe, expect, it, vi } from 'vitest';

import { quoteWithGifts, quoteWithSameArticleOffered } from './cart/cart-gift.fixture';
import { CartGift } from './cart/cart-gift.service';
import { ClientCart } from './cart/client-cart.service';
import { loyaltyDouble, provideLoyalty } from './client-loyalty.fixture';
import { provideRecognised } from './client-orders.fixture';
import { ClientOrders, type PlacedOrder } from './client-orders.service';
import { provideWorkspace, workspaceDouble } from './client-workspace.fixture';
import { OrderContextStore } from './order-context.store';
import { hydrateWith, TEST_CATALOGUE } from './shop/shop-catalogue.fixture';
import { ShopCatalogue } from './shop/shop-catalogue.store';
import { CIDER, provideGifts } from './shop/shop-gifts.fixture';

const QUOTE = (request: { url: string }): boolean => request.url.includes('/shop/quote');
const ORDERS = (request: { url: string }): boolean => request.url.endsWith('/orders');

const GUEST = { firstName: 'Jean', email: 'jean@example.com', phone: '0600000000' };

/** Les deux passations : elles portent le cadeau de la même façon. */
const PATHS: readonly (readonly [string, () => Promise<PlacedOrder | null>])[] = [
  ['avec compte', () => TestBed.inject(ClientOrders).place()],
  ['sans compte', () => TestBed.inject(ClientOrders).placeAsGuest(GUEST)],
];

async function boot(gifts: number, quoted = quoteWithGifts(2, gifts), offers = [CIDER]) {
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
  TestBed.inject(OrderContextStore).choice.set({
    mode: 'pickup',
    place: 'Le Labo',
    at: 'au Labo',
    address: 'Route de la Balme',
    pickupAddressId: 'pick_labo',
    slot: '7 h – 8 h',
    window: { start: '07:00', end: '08:00' },
    date: '2026-09-07',
  });
  TestBed.inject(ClientCart).setQuantity('VIE-001', 2);
  const http = TestBed.inject(HttpTestingController);
  await requoted(http, gifts, quoted);
  return { http, double, cart: TestBed.inject(ClientCart), gift: TestBed.inject(CartGift) };
}

/** Attend le devis que l'écran redemande, et y répond. */
async function requoted(
  http: HttpTestingController,
  gifts: number,
  quoted = quoteWithGifts(2, gifts),
): Promise<void> {
  TestBed.inject(ClientOrders);
  TestBed.tick();
  const asked = await vi.waitUntil(() => http.match(QUOTE).at(-1), { timeout: 3_000 });
  asked.flush(quoted);
  TestBed.tick();
}

function sent(http: HttpTestingController): Promise<TestRequest> {
  return vi.waitUntil(() => http.match(ORDERS).at(0));
}

function bodyOf(request: TestRequest): PlaceOrderPayload | PlaceShopOrderPayload {
  return request.request.body as PlaceOrderPayload | PlaceShopOrderPayload;
}

function refuse(request: TestRequest, code: string): void {
  request.flush(
    { code, message: 'Le cadeau annoncé n’est plus disponible.' },
    { status: 409, statusText: 'Conflict' },
  );
}

describe.each(PATHS)('passer commande %s, avec un cadeau', (_name, place) => {
  it('envoie le cadeau vu, jamais comme une ligne, et le garde pour la confirmation', async () => {
    const { http } = await boot(2);
    const placing = place();
    const request = await sent(http);
    request.flush({ id: 'ord_1', orderNumber: 'CMD-0007' });
    const placed = await placing;

    expect(bodyOf(request)).toMatchObject({
      expectedGiftOfferId: 'gift_cidre',
      expectedGiftQuantity: 2,
      expectedTotalCents: 296,
      lines: [{ sku: 'VIE-001', quantity: 2 }],
    });
    expect(placed?.pieces).toBe(2);
    expect(placed?.gifts).toEqual([{ name: 'Cidre', quantity: 2 }]);
  });

  it('le même article payé et offert : n’envoie que le payé, confirme l’offert à part', async () => {
    const offer = { ...CIDER, item: { ...CIDER.item, sku: 'VIE-001', name: { fr: 'Croissant' } } };
    const { http } = await boot(3, quoteWithSameArticleOffered(2, 3), [offer]);
    const placing = place();
    const request = await sent(http);
    request.flush({ id: 'ord_1', orderNumber: 'CMD-0007' });
    const placed = await placing;

    expect(bodyOf(request)).toMatchObject({
      expectedGiftQuantity: 3,
      lines: [{ sku: 'VIE-001', quantity: 2 }],
    });
    expect(placed?.pieces).toBe(2);
    expect(placed?.gifts).toEqual([{ name: 'Croissant', quantity: 3 }]);
  });

  it('sans cadeau au devis, n’en parle pas', async () => {
    const { http } = await boot(0);
    const placing = place();
    const request = await sent(http);
    request.flush({ id: 'ord_1', orderNumber: 'CMD-0007' });
    const placed = await placing;

    expect(Object.keys(bodyOf(request)).filter((key) => key.includes('Gift'))).toEqual([]);
    expect(placed?.gifts).toBeUndefined();
  });

  it('épuisé (409) : relit offres et devis, ne renvoie rien, puis passe sans cadeau', async () => {
    const { http, double, cart, gift } = await boot(2);
    const placing = place();
    const first = await sent(http);
    refuse(first, ORDER_GIFT_EXHAUSTED);

    expect(await placing).toBeNull();
    expect(gift.ranOut()).toBe(true);
    expect(gift.line()).toBeNull();
    expect(double.refreshed).toBe(1);
    expect(cart.count()).toBe(2);
    expect(TestBed.inject(ClientOrders).refusal()).toBeNull();

    await requoted(http, 0);
    // Aucun renvoi automatique : le second envoi attend un second geste.
    http.expectNone(ORDERS);

    const again = place();
    const second = await sent(http);
    second.flush({ id: 'ord_1', orderNumber: 'CMD-0007' });
    expect((await again)?.gifts).toBeUndefined();
    expect(gift.ranOut()).toBe(false);
    expect(Object.keys(bodyOf(second)).filter((key) => key.includes('Gift'))).toEqual([]);
    // La même tentative : la clé n'a rien écrit au serveur.
    expect(bodyOf(second).idempotencyKey).toBe(bodyOf(first).idempotencyKey);
  });

  it('un autre 409 se dit comme d’habitude, et le cadeau reste', async () => {
    const { http, gift } = await boot(2);
    const placing = place();
    refuse(await sent(http), 'orders.cutoff_passed');

    expect(await placing).toBeNull();
    expect(gift.ranOut()).toBe(false);
    expect(gift.line()?.quantity).toBe(2);
    expect(TestBed.inject(ClientOrders).refusal()).not.toBeNull();
  });
});
