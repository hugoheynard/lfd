import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { AuthFacade } from '../../auth/auth.facade';
import { ClientAudience } from '../client-audience.service';
import { ClientContext } from '../client-context.service';
import { WORKSPACE_WAIT_MS } from '../workspace-known';
import { OrderOpeningStore } from './order-opening.store';
import { publicOperationGuard, rejudgeShop } from './public-operation.guard';
import { ShopCatalogue } from './shop-catalogue.store';

@Component({ selector: 'app-blank', template: '' })
class Blank {}

interface Case {
  readonly key?: string | null;
  readonly signedIn?: boolean;
  readonly workspace?: string | null;
  readonly audience?: 'b2b' | 'b2c' | null;
}

const SERVED = 'GAL-4';

/** Les vraies routes de la boutique et de l'accueil, écrans vidés. */
function boot({ key = 'galette-2027', signedIn = false, workspace = null, audience }: Case): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: '', pathMatch: 'full', redirectTo: 'bienvenue' },
        { path: 'bienvenue', component: Blank, canActivate: [publicOperationGuard] },
        {
          path: 'boutique',
          component: Blank,
          canActivate: [publicOperationGuard],
          runGuardsAndResolvers: rejudgeShop,
          children: [
            { path: '', children: [] },
            { path: 'article/:sku', children: [] },
          ],
        },
        { path: 'galette-des-rois', component: Blank },
      ]),
      { provide: AuthFacade, useValue: { authGate$: () => of(signedIn) } },
      { provide: ClientContext, useValue: { prefix: signal(workspace) } },
      {
        provide: ClientAudience,
        useValue: { current: signal(audience === undefined ? 'b2c' : audience) },
      },
      {
        provide: OrderOpeningStore,
        useValue: { hydrate: () => Promise.resolve(), b2cOperationKey: signal(key) },
      },
      {
        provide: ShopCatalogue,
        useValue: {
          hydrate: () => Promise.resolve(),
          itemOf: (sku: string) => (sku === SERVED ? { sku } : null),
        },
      },
    ],
  });
}

async function at(url: string): Promise<string> {
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  return router.url;
}

describe('publicOperationGuard', () => {
  beforeEach(() => {
    boot({});
  });

  it.each(['/', '/bienvenue', '/boutique', '/boutique?rayon=x'])(
    'renvoie un visiteur de %s vers la page',
    async (url) => {
      expect(await at(url)).toBe('/galette-des-rois');
    },
  );

  it('renvoie un particulier connecté', async () => {
    boot({ signedIn: true, workspace: 'perso' });
    expect(await at('/boutique')).toBe('/galette-des-rois');
  });

  it('laisse passer un client servi en pro', async () => {
    boot({ signedIn: true, workspace: 'cmp_1', audience: 'b2b' });
    expect(await at('/boutique')).toBe('/boutique');
    expect(await at('/bienvenue')).toBe('/bienvenue');
  });

  it(
    'laisse passer un connecté dont l’espace reste inconnu',
    async () => {
      boot({ signedIn: true, workspace: null, audience: null });
      expect(await at('/bienvenue')).toBe('/bienvenue');
    },
    WORKSPACE_WAIT_MS + 2_000,
  );

  it('laisse passer la visite pro, et renvoie dès qu’elle cesse', async () => {
    expect(await at('/boutique#pro')).toBe('/boutique#pro');
    expect(await at('/boutique')).toBe('/galette-des-rois');
  });

  it('ouvre la fiche d’un article de l’opération, et la page à sa fermeture', async () => {
    expect(await at(`/boutique/article/${SERVED}`)).toBe(`/boutique/article/${SERVED}`);
    expect(await at('/boutique')).toBe('/galette-des-rois');
  });

  it('renvoie la fiche d’un autre article', async () => {
    expect(await at('/boutique/article/CROISSANT')).toBe('/galette-des-rois');
  });

  it('sans clé, ne fait rien', async () => {
    boot({ key: null });
    expect(await at('/')).toBe('/bienvenue');
    expect(await at('/boutique/article/CROISSANT')).toBe('/boutique/article/CROISSANT');
  });
});
