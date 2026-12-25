import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { AuthFacade } from '../../auth/auth.facade';
import { RECOGNISED } from '../client-orders.fixture';
import { provideWorkspace, workspaceDouble } from '../client-workspace.fixture';
import { ProVisit } from './pro-visit.service';
import { hydrateWith, operationCatalogue, TEST_CATALOGUE } from './shop-catalogue.fixture';
import { ShopCatalogue } from './shop-catalogue.store';
import { CIDER } from './shop-gifts.fixture';
import { ShopGifts } from './shop-gifts.store';

const VISITOR_AUTH = {
  ...RECOGNISED,
  isAuthenticated: () => false,
  accessToken$: () => of(''),
};

interface World {
  readonly workspace: string | null;
  readonly operation?: boolean;
  readonly proVisit?: boolean;
}

function boot({ workspace, operation = true, proVisit = false }: World) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideWorkspace(workspaceDouble(workspace)),
      { provide: AuthFacade, useValue: workspace === null ? VISITOR_AUTH : RECOGNISED },
      { provide: ProVisit, useValue: { active: signal(proVisit) } },
    ],
  });
  hydrateWith(
    TestBed.inject(ShopCatalogue),
    operation ? operationCatalogue('open') : TEST_CATALOGUE,
  );
  const gifts = TestBed.inject(ShopGifts);
  TestBed.tick();
  return { gifts, http: TestBed.inject(HttpTestingController) };
}

const GIFTS = (request: { url: string }): boolean => request.url.includes('/shop/gifts');
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

describe('ShopGifts — les offres cadeau annoncées', () => {
  it('un visiteur lit la route publique, sans espace', async () => {
    const { gifts, http } = boot({ workspace: null });

    const asked = http.expectOne(GIFTS);
    expect(asked.request.url.endsWith('/shop/gifts')).toBe(true);
    expect(asked.request.headers.has('Authorization')).toBe(false);
    asked.flush([CIDER]);
    await settled();

    expect(gifts.offerFor(['VIE-001'])?.offerId).toBe('gift_cidre');
    expect(gifts.offerFor(['PAI-001'])).toBeNull();
  });

  it.each(['perso', 'cmp_1'])('l’espace %s lit la route reconnue, à son nom', (workspace) => {
    const { http } = boot({ workspace });

    const asked = http.expectOne(GIFTS);
    expect(asked.request.url.endsWith('/shop/gifts/mine')).toBe(true);
    expect(
      [...asked.request.headers.keys()].map((key) => asked.request.headers.get(key)),
    ).toContain(workspace);
  });

  it.each([404, 500])('un échec %i vaut « aucune offre »', async (status) => {
    const { gifts, http } = boot({ workspace: null });
    http.expectOne(GIFTS).flush({}, { status, statusText: 'refus' });
    await settled();

    expect(gifts.offers()).toEqual([]);
    expect(gifts.loaded()).toBe(true);
  });

  it('sans opération servie, ou en visite pro, rien ne se demande', () => {
    boot({ workspace: null, operation: false }).http.expectNone(GIFTS);
    boot({ workspace: null, proVisit: true }).http.expectNone(GIFTS);
  });

  it('se relit à la demande, et ce qui est épuisé disparaît', async () => {
    const { gifts, http } = boot({ workspace: null });
    http.expectOne(GIFTS).flush([CIDER]);
    await settled();

    void gifts.refresh();
    http.expectOne(GIFTS).flush([]);
    await settled();

    expect(gifts.offers()).toEqual([]);
  });
});
