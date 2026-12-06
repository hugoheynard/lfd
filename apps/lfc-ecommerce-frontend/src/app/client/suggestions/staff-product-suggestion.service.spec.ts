import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { ProductSuggestionView } from '@lfd/shop-contracts';
import type { ProductAudienceEvent } from '@lfd/shop-contracts/shop-values';
import { signal } from '@angular/core';
import { WORKSPACE_HEADER } from '@lfd/contracts/workspace';
import { of } from 'rxjs';

import { AuthFacade } from '../../auth/auth.facade';
import type { AudienceOrigin } from '../audience/product-audience-queue';
import { ProductAudience } from '../audience/product-audience.service';
import { ClientCart } from '../cart/client-cart.service';
import { provideWorkspace, workspaceDouble } from '../client-workspace.fixture';
import {
  hydrateWith,
  LOCKED_ITEM,
  TEST_CATALOGUE,
  TEST_ITEMS,
} from '../shop/shop-catalogue.fixture';
import { ShopCatalogue } from '../shop/shop-catalogue.store';
import { StaffProductSuggestion } from './staff-product-suggestion.service';

const BAGUETTE = TEST_ITEMS.find((item) => item.sku === 'PAI-001');
if (BAGUETTE === undefined) {
  throw new RangeError('la fixture du catalogue n’a plus de PAI-001');
}

const STAFF_PICK: ProductSuggestionView = {
  sku: 'PAI-001',
  item: BAGUETTE,
  reason: { source: 'staff', ruleId: '01jrule', phrase: null },
};

const ROUTE = (request: { url: string }): boolean =>
  request.url.endsWith('/shop/suggestions/product');

class RecordingAudience {
  readonly events: { sku: string; event: ProductAudienceEvent; origin: AudienceOrigin | null }[] =
    [];
  record(sku: string, event: ProductAudienceEvent, origin: AudienceOrigin | null = null): void {
    this.events.push({ sku, event, origin });
  }
}

function boot() {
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
  hydrateWith(TestBed.inject(ShopCatalogue), TEST_CATALOGUE);
  return {
    pick: TestBed.inject(StaffProductSuggestion),
    cart: TestBed.inject(ClientCart),
    http: TestBed.inject(HttpTestingController),
    audience,
  };
}

/** Zoneless : on pousse l'effet, puis on laisse charger le morceau et répondre. */
async function answer(
  http: HttpTestingController,
  views: readonly ProductSuggestionView[],
): Promise<unknown> {
  TestBed.tick();
  const asked = await vi.waitFor(() => http.expectOne(ROUTE));
  asked.flush(views);
  await vi.waitFor(() => Promise.resolve());
  await new Promise((resolve) => setTimeout(resolve, 0));
  TestBed.tick();
  return asked.request.body;
}

describe('StaffProductSuggestion', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('ne demande rien tant qu’aucune fiche n’est ouverte', () => {
    const { http } = boot();
    TestBed.tick();

    http.expectNone(ROUTE);
  });

  it('demande UNE fois par ouverture, avec la fiche et le panier, et compte l’affichage', async () => {
    const { pick, cart, http, audience } = boot();
    cart.add('VIE-002');
    pick.open('VIE-001');

    const body = await answer(http, [STAFF_PICK]);
    cart.add('VIE-003');
    TestBed.tick();

    expect(body).toEqual({ sku: 'VIE-001', skus: ['VIE-002'], target: null });
    http.expectNone(ROUTE);
    expect(pick.current()).toEqual(STAFF_PICK);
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
    pick.open('VIE-001');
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
    pick.open('VIE-001');
    await answer(http, [STAFF_PICK]);

    pick.taken(STAFF_PICK);

    expect(audience.events.map(({ event }) => event)).toEqual([
      'suggestion_shown',
      'suggestion_added',
    ]);
  });

  it('une réponse vide ne montre rien ; fermer efface ; rouvrir redemande', async () => {
    const { pick, http } = boot();
    pick.open('VIE-001');
    await answer(http, []);
    expect(pick.current()).toBeNull();

    pick.close();
    pick.open('VIE-002');
    await answer(http, [STAFF_PICK]);
    expect(pick.current()).toEqual(STAFF_PICK);

    pick.close();
    TestBed.tick();
    expect(pick.current()).toBeNull();
  });

  it('ne montre pas un article déjà au panier', async () => {
    const { pick, cart, http } = boot();
    cart.add('PAI-001');
    pick.open('VIE-001');
    await answer(http, [STAFF_PICK]);

    expect(pick.current()).toBeNull();
  });

  /** `plan-articles-sur-mesure.md`, L3 : un article verrouillé n'est jamais suggéré. */
  it('ne suggère jamais un article réservé à un autre compte', async () => {
    const { pick, http } = boot();
    pick.open('VIE-001');
    await answer(http, [{ ...STAFF_PICK, sku: LOCKED_ITEM.sku, item: LOCKED_ITEM }]);

    expect(pick.current()).toBeNull();
  });
});

/** Lot d de `caching-usage/dans-quel-espace-est-le-client.md` : la brique range la suggestion par espace. */
describe('StaffProductSuggestion — rangée par espace', () => {
  const MINE = (request: { url: string }): boolean =>
    request.url.endsWith('/shop/suggestions/product/mine');

  it('rien de l’ancien espace n’est rendu après une bascule, même si sa réponse arrive tard', async () => {
    TestBed.resetTestingModule();
    const workspace = workspaceDouble();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideWorkspace(workspace),
        {
          provide: AuthFacade,
          useValue: { isAuthenticated: signal(true), accessToken$: () => of('jeton') },
        },
        { provide: ProductAudience, useValue: new RecordingAudience() },
      ],
    });
    const pick = TestBed.inject(StaffProductSuggestion);
    const http = TestBed.inject(HttpTestingController);

    pick.open('VIE-001');
    TestBed.tick();
    const personal = await vi.waitFor(() => http.expectOne(MINE));
    expect(personal.request.headers.get(WORKSPACE_HEADER)).toBe('personal');

    workspace.choose('cmp_pro');
    TestBed.tick();
    personal.flush([STAFF_PICK]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    expect(pick.current()).toBeNull();

    const pro = await vi.waitFor(() => http.expectOne(MINE));
    expect(pro.request.headers.get(WORKSPACE_HEADER)).toBe('cmp_pro');
    pro.flush([STAFF_PICK]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();

    expect(pick.current()).toEqual(STAFF_PICK);
    http.verify();
  });
});
