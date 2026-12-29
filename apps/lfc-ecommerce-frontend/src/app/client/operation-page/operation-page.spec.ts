import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { ShopItemView, ShopOperationView } from '@lfd/contracts';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthFacade } from '../../auth/auth.facade';
import { CartFulfillmentDays } from '../shop/cart-fulfillment-days.service';
import { OrderDoors } from '../shop/order-doors';
import { ServicePoints } from '../shop/pickup-points.store';
import { TEST_ITEMS } from '../shop/shop-catalogue.fixture';
import { type CatalogueStatus, ShopCatalogue } from '../shop/shop-catalogue.store';
import { ServiceDayNotice } from '../shop/service-day-notice';
import { OperationPage } from './operation-page';

const GALETTES: readonly ShopItemView[] = TEST_ITEMS.slice(0, 2).map((item) => ({
  ...item,
  image: null,
}));

const GALETTE: ShopOperationView = {
  key: 'galette-2027',
  name: { fr: 'Galette des rois' },
  lede: { fr: 'À qui la couronne ?' },
  image: null,
  state: 'open',
  orderFrom: '2026-12-26T07:00:00.000Z',
  orderUntil: null,
  pickupFrom: '2026-12-27',
  pickupUntil: null,
  skus: GALETTES.map((item) => item.sku),
};

interface Given {
  readonly operation?: ShopOperationView | null;
  readonly status?: CatalogueStatus;
  /** L'adresse d'une famille, au lieu de celle d'une opération. */
  readonly family?: string;
}

// jsdom n'en a pas, et le jeu de la fève attend d'être à l'écran pour se charger.
vi.stubGlobal(
  'IntersectionObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  },
);

const startPickup = vi.fn(() => Promise.resolve(true));

async function mount(given: Given = {}): Promise<HTMLElement> {
  const operation = given.operation === undefined ? GALETTE : given.operation;
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          paramMap: of(
            convertToParamMap(given.family === undefined ? { key: 'galette-2027' } : {}),
          ),
          data: of(given.family === undefined ? {} : { operationFamily: given.family }),
        },
      },
      {
        provide: ShopCatalogue,
        useValue: {
          status: signal(given.status ?? 'ready'),
          operationOf: () => operation,
          operations: signal(operation === null ? [] : [operation]),
          itemOf: (sku: string) => GALETTES.find((item) => item.sku === sku) ?? null,
          hydrate: () => Promise.resolve(),
          refreshIfStale: () => Promise.resolve(),
        },
      },
      {
        provide: ServicePoints,
        useValue: { pickups: signal([]), hydrate: () => Promise.resolve() },
      },
      { provide: OrderDoors, useValue: { pickupOpen: signal(true), startPickup } },
      { provide: ServiceDayNotice, useValue: {} },
      { provide: CartFulfillmentDays, useValue: {} },
      { provide: AuthFacade, useValue: { isAuthenticated: signal(false) } },
    ],
  });
  // La grille et la fiche ont leurs propres suites : ici, on éprouve l'assemblage.
  TestBed.overrideComponent(OperationPage, {
    set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
  });
  await TestBed.compileComponents();
  const fixture = TestBed.createComponent(OperationPage);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

afterEach(() => {
  TestBed.resetTestingModule();
  startPickup.mockClear();
});

describe('OperationPage', () => {
  it('une autre opération garde la grille, et ouvre le choix du jour', async () => {
    const root = await mount({ operation: { ...GALETTE, key: 'noel-2026' } });
    expect(root.querySelector('app-shelf-grid')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('[data-test="operation-choose-day"]')?.click();
    expect(startPickup).toHaveBeenCalledOnce();
  });

  it('la galette se réserve en une carte', async () => {
    const root = await mount();
    expect(root.querySelector('h1')?.textContent).toBe('Galette des rois');
    expect(root.querySelector('app-galette-booking')).not.toBeNull();
    expect(root.querySelector('app-shelf-grid')).toBeNull();
  });

  it('l’en-tête de la galette n’a ni dessin ni porte des professionnels', async () => {
    const root = await mount();
    expect(root.querySelector('.art')).toBeNull();
    expect(root.querySelector('[data-test="operation-pro"]')).toBeNull();
  });

  it('une autre opération garde son dessin et la porte des professionnels', async () => {
    const root = await mount({ operation: { ...GALETTE, key: 'noel-2026' } });
    expect(root.querySelector('.art')).not.toBeNull();
    expect(root.querySelector('[data-test="operation-pro"]')).not.toBeNull();
  });

  it('une photo passe en fond de l’en-tête, sans dessin par-dessus', async () => {
    const image = { url: 'https://media.example.test/galette.jpg', alt: '' };
    const root = await mount({ operation: { ...GALETTE, image } });
    expect(root.querySelector('.backdrop')?.getAttribute('src')).toContain('galette.jpg');
    expect(root.querySelector('.art')).toBeNull();
  });

  it('avant l’ouverture : le décompte, et pas encore de jour à choisir', async () => {
    const root = await mount({ operation: { ...GALETTE, state: 'announced' } });
    expect(root.querySelector('app-operation-countdown')).not.toBeNull();
    expect(root.querySelector('[data-test="operation-choose-day"]')).toBeNull();
  });

  it('sur /galette-des-rois, montre l’opération de galette du moment', async () => {
    const root = await mount({ family: 'galette' });
    expect(root.querySelector('h1')?.textContent).toBe('Galette des rois');
  });

  it('sur /galette-des-rois, une autre opération ne prend pas sa place', async () => {
    const root = await mount({ family: 'galette', operation: { ...GALETTE, key: 'noel-2026' } });
    expect(root.querySelector('h1')).toBeNull();
    expect(root.querySelector('fold-empty-state')).not.toBeNull();
  });

  it('distingue le chargement, la panne et l’opération absente', async () => {
    const loading = await mount({ operation: null, status: 'loading' });
    expect(loading.querySelector('fold-loading')).not.toBeNull();
    TestBed.resetTestingModule();
    const failed = await mount({ operation: null, status: 'failed' });
    expect(failed.querySelector('fold-empty-state[tone="alert"]')).not.toBeNull();
    TestBed.resetTestingModule();
    const missing = await mount({ operation: null });
    expect(missing.querySelector('fold-empty-state:not([tone])')).not.toBeNull();
  });
});
