import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { CartSuggestionView, ShopQuoteView } from '@lfd/contracts';
import type { ProductAudienceEvent } from '@lfd/contracts/shop-values';
import { of } from 'rxjs';

import { AuthFacade } from '../../auth/auth.facade';
import type { AudienceOrigin } from '../audience/product-audience-queue';
import { ProductAudience } from '../audience/product-audience.service';
import { provideWorkspace, workspaceDouble } from '../client-workspace.fixture';
import { hydrateWith, TEST_CATALOGUE, TEST_ITEMS } from '../shop/shop-catalogue.fixture';
import { OrderOpeningStore } from '../shop/order-opening.store';
import { ShopCatalogue } from '../shop/shop-catalogue.store';
import { ClientCart } from './client-cart.service';
import { QUOTE_DEBOUNCE_MS } from './shop-quote.service';
import { CART_SUGGESTION_DEBOUNCE_MS, StaffCartSuggestion } from './staff-cart-suggestion.service';

const BAGUETTE = TEST_ITEMS.find((item) => item.sku === 'PAI-001');
if (BAGUETTE === undefined) {
  throw new RangeError('la fixture du catalogue n’a plus de PAI-001');
}

const STAFF_PICK: CartSuggestionView = {
  sku: 'PAI-001',
  item: BAGUETTE,
  reason: { source: 'staff', ruleId: '01jrule', phrase: { fr: 'Avec un croissant, la baguette' } },
};

/** La calculée (R2) : le café, souvent pris avec le croissant. */
const DATA_PICK: CartSuggestionView = {
  sku: 'PAI-001',
  item: BAGUETTE,
  reason: { source: 'data', kind: 'bought_with', withSku: 'VIE-001', withName: 'Croissant' },
};

const ROUTE = (request: { url: string }): boolean => request.url.endsWith('/shop/suggestions/cart');

/** Les gestes comptés, sans file ni réseau. */
class RecordingAudience {
  readonly events: { sku: string; event: ProductAudienceEvent; origin: AudienceOrigin | null }[] =
    [];
  record(sku: string, event: ProductAudienceEvent, origin: AudienceOrigin | null = null): void {
    this.events.push({ sku, event, origin });
  }
}

function boot(hydrated = true) {
  TestBed.resetTestingModule();
  const audience = new RecordingAudience();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideWorkspace(workspaceDouble()),
      {
        provide: AuthFacade,
        useValue: { isAuthenticated: () => false, accessToken$: () => of('') },
      },
      { provide: ProductAudience, useValue: audience },
    ],
  });
  if (hydrated) {
    hydrateWith(TestBed.inject(ShopCatalogue), TEST_CATALOGUE);
  }
  return {
    pick: TestBed.inject(StaffCartSuggestion),
    cart: TestBed.inject(ClientCart),
    http: TestBed.inject(HttpTestingController),
    audience,
  };
}

/** Zoneless : on pousse les effets, on avance l'anti-rebond, on laisse charger le morceau. */
async function settle(): Promise<void> {
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(CART_SUGGESTION_DEBOUNCE_MS);
  TestBed.tick();
}

async function answer(
  http: HttpTestingController,
  views: readonly CartSuggestionView[],
): Promise<unknown> {
  const asked = await vi.waitFor(() => http.expectOne(ROUTE));
  asked.flush(views);
  await vi.advanceTimersByTimeAsync(0);
  TestBed.tick();
  return asked.request.body;
}

/** Le devis répond : le panier est chiffré, la demande de suggestions part. */
async function priced(http: HttpTestingController): Promise<void> {
  const quote = await vi.waitFor(() => http.expectOne(QUOTE));
  quote.flush(PRICED);
  await vi.advanceTimersByTimeAsync(0);
  await settle();
}

describe('StaffCartSuggestion', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ne demande ni ne montre rien quand une opération est montrée seule', async () => {
    const { pick, http } = boot();
    TestBed.inject(OrderOpeningStore).receive({
      ordersOpenToB2b: true,
      ordersOpenToB2c: true,
      b2cOperationKey: 'galette-2027',
    });
    pick.open();
    await settle();

    http.expectNone(ROUTE);
    expect(pick.shown()).toEqual([]);
  });

  it('ne demande rien tant que le panier n’est pas ouvert', async () => {
    const { http } = boot();
    await settle();

    http.expectNone(ROUTE);
  });

  it('demande UNE fois pour une salve de gestes, avec le panier, et compte l’affichage une fois', async () => {
    const { pick, cart, http, audience } = boot();
    pick.open();
    cart.add('VIE-001');
    cart.add('VIE-001');
    cart.add('VIE-002');
    await settle();
    await priced(http);

    const body = await answer(http, [STAFF_PICK]);

    expect(body).toEqual({
      skus: ['VIE-001', 'VIE-002'],
      target: null,
      cartTotalCents: PRICED.totalCents,
    });
    expect(pick.shown()).toEqual([STAFF_PICK]);
    TestBed.tick();
    expect(audience.events).toEqual([
      {
        sku: 'PAI-001',
        event: 'suggestion_shown',
        origin: { source: 'staff', placement: '01jrule' },
      },
    ]);
  });

  it('l’ouverture de la fiche compte le clic, le « + » l’ajout — chacun le sien, à la règle', async () => {
    const { pick, http, audience } = boot();
    pick.open();
    await settle();
    await answer(http, [STAFF_PICK]);

    pick.opened(STAFF_PICK);
    pick.taken(STAFF_PICK);

    expect(audience.events.map(({ event, origin }) => [event, origin?.placement])).toEqual([
      ['suggestion_shown', '01jrule'],
      ['suggestion_clicked', '01jrule'],
      ['suggestion_added', '01jrule'],
    ]);
  });

  it('le « + » seul ne compte pas de clic', async () => {
    const { pick, http, audience } = boot();
    pick.open();
    await settle();
    await answer(http, [STAFF_PICK]);

    pick.taken(STAFF_PICK);

    expect(audience.events.map(({ event }) => event)).toEqual([
      'suggestion_shown',
      'suggestion_added',
    ]);
  });

  it('ne montre plus l’article une fois au panier, et une liste vide ne montre rien', async () => {
    const { pick, cart, http } = boot();
    pick.open();
    await settle();
    await answer(http, [STAFF_PICK]);

    cart.add('PAI-001');
    expect(pick.shown()).toEqual([]);
    await settle();
    await priced(http);
    await answer(http, []);
    expect(pick.shown()).toEqual([]);
  });

  it('un échec laisse la relance : aucune suggestion', async () => {
    const { pick, http } = boot();
    pick.open();
    await settle();
    const asked = await vi.waitFor(() => http.expectOne(ROUTE));
    asked.flush('panne', { status: 500, statusText: 'Server Error' });
    await vi.advanceTimersByTimeAsync(0);

    expect(pick.shown()).toEqual([]);
  });

  it('R2 : montre la calculée après la décidée, et compte chacune à sa source', async () => {
    const { pick, http, audience } = boot();
    pick.open();
    await settle();
    const coffee = { ...DATA_PICK, sku: 'VIE-002', item: { ...BAGUETTE, sku: 'VIE-002' } };
    await answer(http, [STAFF_PICK, coffee]);
    TestBed.tick();

    pick.taken(coffee);

    expect(pick.shown()).toEqual([STAFF_PICK, coffee]);
    expect(audience.events.map(({ sku, event, origin }) => [sku, event, origin])).toEqual([
      ['PAI-001', 'suggestion_shown', { source: 'staff', placement: '01jrule' }],
      ['VIE-002', 'suggestion_shown', { source: 'data', placement: 'bought_with' }],
      ['VIE-002', 'suggestion_added', { source: 'data', placement: 'bought_with' }],
    ]);
  });

  it('RS8 : envoie le total que le client lit, seulement une fois le panier chiffré', async () => {
    const { pick, cart, http } = boot();
    pick.open();
    cart.add('VIE-001');
    await settle();

    const quote = await vi.waitFor(() => http.expectOne(QUOTE));
    quote.flush(PRICED);
    await vi.advanceTimersByTimeAsync(0);
    await settle();

    expect(await answer(http, [])).toEqual({
      skus: ['VIE-001'],
      target: null,
      cartTotalCents: PRICED.totalCents,
    });
  });

  /**
   * Régression : la demande partait sans total pendant le chiffrage, puis
   * repartait avec — deux demandes par geste, la seconde fixant la fin d'un
   * changement d'espace (jusqu'à 3,5 s mesurées en production, 2026-11-04).
   */
  it('ne demande qu’une fois par geste : rien pendant que le panier se chiffre', async () => {
    const { pick, cart, http } = boot();
    pick.open();
    cart.add('VIE-001');
    await settle();
    http.expectNone(ROUTE);

    const quote = await vi.waitFor(() => http.expectOne(QUOTE));
    quote.flush(PRICED);
    await vi.advanceTimersByTimeAsync(0);
    await settle();
    await answer(http, []);
    http.expectNone(ROUTE);
  });

  /**
   * Régression : au démarrage, le panier arrive avant le catalogue ; le devis
   * n'a encore aucune ligne à chiffrer et reste `idle` (pas `loading`). Avec
   * le délai à 100 ms, la demande partait sans total puis repartait avec —
   * deux demandes, vues en production le 2026-11-05.
   */
  it('un panier arrivé avant le catalogue n’envoie rien avant son premier total', async () => {
    localStorage.setItem('lfc.cart', JSON.stringify({ 'VIE-001': 1 }));
    const { pick, http } = boot(false);
    pick.open();
    await settle();
    http.expectNone(ROUTE);

    hydrateWith(TestBed.inject(ShopCatalogue), TEST_CATALOGUE);
    await settle();

    await priced(http);
    await answer(http, []);
    http.expectNone(ROUTE);
  });

  /**
   * Le délai des suggestions est passé de 400 à 100 ms, sous celui du devis
   * (2026-11-05) : l'annulation vient du passage du devis en `loading`, posé
   * avant son attente. Une salve de clics ne doit toujours rien demander.
   */
  it('une salve de clics plus longue que son délai ne demande rien avant le total', async () => {
    const { pick, cart, http } = boot();
    pick.open();
    cart.add('VIE-001');
    await vi.advanceTimersByTimeAsync(CART_SUGGESTION_DEBOUNCE_MS * 2);
    cart.add('VIE-001');
    await vi.advanceTimersByTimeAsync(CART_SUGGESTION_DEBOUNCE_MS * 2);
    http.expectNone(ROUTE);
    await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS);
    await settle();
    http.expectNone(ROUTE);
  });
});

const QUOTE = (request: { url: string }): boolean =>
  request.url.endsWith('/shop/quote') || request.url.endsWith('/shop/quote/mine');

/** Un panier chiffré : TTC pour un client qui ne règle pas au compte. */
const PRICED: ShopQuoteView = {
  lines: [],
  subtotalHtCents: 2_000,
  discountCents: 0,
  discountAdjustment: null,
  voucherDiscountCents: 0,
  deliveryFeeCents: 0,
  deliveryVatMode: 'standard',
  vat: [{ rate: 5.5, amountCents: 110 }],
  pretaxCents: 2000,
  totalCents: 2_110,
};
