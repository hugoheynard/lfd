import { Component, type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { AdminOrderRow, AdminOrdersPage, AdminOrdersQuery } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { FROM_ORDER_LIST } from '../order-list-return';
import { SitePaletteService } from '../../shared/logistics-colors/site-palette.service';
import { AdminOrdersService } from '../orders.service';
import { OrderDraftBoardService } from '../order-draft-board.service';
import { OpenShopCartsService } from '../open-shop-carts.service';
import { PermissionsStore } from '../../auth/permissions.store';
import { AccountingAdjustmentsService } from '../../comptabilite/accounting-adjustments.service';
import { OrdersListPage } from './orders-list-page';

/**
 * Ce que ces cas tiennent : l'URL est la SEULE source des filtres (un filtre
 * posé s'y écrit, une adresse partagée les rend), la page numérotée vit dans
 * l'adresse à côté d'eux et un filtre ramène à la première, et ouvrir une
 * commande dit au détail qu'on vient d'ici.
 */

@Component({ template: '' })
class Blank {}

function row(id: string): AdminOrderRow {
  return {
    id,
    orderNumber: `CMD-${id}`,
    placedAt: '2026-10-12T08:00:00.000Z',
    status: 'placed',
    offPlan: false,
    supply: 'planned',
    shortfallReportedAt: null,
    paymentStatus: 'paid',
    settlement: 'paid',
    fulfillmentMethod: 'pickup',
    fulfillmentDay: '2026-10-14',
    clientele: 'pro',
    siteId: null,
    pickupLabel: null,
    fulfillmentWindow: null,
    subtotalCents: 1000,
    vatCents: 55,
    totalCents: 1055,
    customerLabel: 'Café du Port',
    companyId: 'co_1',
    companyDisplayName: 'Café du Port',
    origin: 'self_service',
    entryOrigin: null,
  };
}

class FakeOrders {
  readonly calls: Partial<AdminOrdersQuery>[] = [];
  readonly pages: (AdminOrdersPage | Error)[] = [];

  async list(filters: Partial<AdminOrdersQuery> = {}): Promise<AdminOrdersPage> {
    // Les comptes du masthead (`limit: 1`) ne sont pas la liste : ils ne consomment rien.
    if (filters.limit === 1) {
      return { rows: [], nextCursor: null, total: 0 };
    }
    this.calls.push(filters);
    const next = this.pages.shift() ?? { rows: [], nextCursor: null, total: 0 };
    if (next instanceof Error) {
      throw next;
    }
    return next;
  }
}

async function open(
  url: string,
  orders: FakeOrders,
  openCarts: readonly unknown[] = [],
  extra: readonly Provider[] = [],
) {
  TestBed.configureTestingModule({
    providers: [
      ...extra,
      provideRouter(
        [
          { path: 'commandes', component: OrdersListPage },
          {
            path: 'commandes/a-constater',
            component: OrdersListPage,
            data: { adjustmentsView: 'to_confirm' },
          },
          { path: 'commandes/:orderId', component: Blank },
        ],
        withComponentInputBinding(),
      ),
      { provide: AdminOrdersService, useValue: orders },
      { provide: SitePaletteService, useValue: { palette: () => Promise.resolve({ sites: [] }) } },
      {
        provide: OrderDraftBoardService,
        useValue: { read: () => Promise.resolve({ rows: [], missing: [] }) },
      },
      { provide: OpenShopCartsService, useValue: { list: () => Promise.resolve(openCarts) } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await settle(harness);
  return harness;
}

async function settle(harness: RouterTestingHarness): Promise<void> {
  for (let i = 0; i < 4; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    harness.detectChanges();
    await harness.fixture.whenStable();
  }
}

function emit(harness: RouterTestingHarness, filter: string, output: string, value: string): void {
  const control = harness.fixture.debugElement.query(By.css(`[data-filter="${filter}"]`));
  (control.componentInstance as Record<string, { emit(v: string): void }>)[output]!.emit(value);
}

function root(harness: RouterTestingHarness): HTMLElement {
  return harness.fixture.nativeElement as HTMLElement;
}

describe('OrdersListPage — la liste de toutes les commandes', () => {
  it("lit ses filtres dans l'adresse et les passe au serveur", async () => {
    const orders = new FakeOrders();
    await open('/commandes?clientele=pro&method=delivery&placedFrom=2026-10-01&q=port', orders);
    expect(orders.calls.at(-1)).toEqual({
      clientele: 'pro',
      method: 'delivery',
      placedFrom: '2026-10-01',
      q: 'port',
      hideCancelled: true,
      page: 1,
      limit: 50,
    });
  });

  it("jette une valeur inconnue au lieu de l'envoyer au serveur", async () => {
    const orders = new FakeOrders();
    await open('/commandes?status=nimporte&placedTo=hier', orders);
    expect(orders.calls.at(-1)).toEqual({ hideCancelled: true, page: 1, limit: 50 });
  });

  it("écrit un filtre posé dans l'adresse, et recharge", async () => {
    const orders = new FakeOrders();
    const harness = await open('/commandes?method=pickup', orders);
    emit(harness, 'clientele', 'selectionChange', 'public');
    await settle(harness);
    const url = TestBed.inject(Router).url;
    expect(url).toContain('clientele=public');
    expect(url).toContain('method=pickup');
    expect(orders.calls.at(-1)).toEqual({
      clientele: 'public',
      method: 'pickup',
      hideCancelled: true,
      page: 1,
      limit: 50,
    });
  });

  it("« Tous » retire le filtre de l'adresse", async () => {
    const orders = new FakeOrders();
    const harness = await open('/commandes?clientele=pro', orders);
    emit(harness, 'clientele', 'selectionChange', 'any');
    await settle(harness);
    expect(TestBed.inject(Router).url).toBe('/commandes');
  });

  it("la recherche s'écrit en `q`, et un champ vidé la retire", async () => {
    const orders = new FakeOrders();
    const harness = await open('/commandes', orders);
    emit(harness, 'q', 'searchChange', 'léa martin');
    await settle(harness);
    expect(orders.calls.at(-1)).toEqual({
      q: 'léa martin',
      hideCancelled: true,
      page: 1,
      limit: 50,
    });
    emit(harness, 'q', 'searchChange', '');
    await settle(harness);
    expect(TestBed.inject(Router).url).toBe('/commandes');
  });

  it('une adresse à trois tranches les relit en un seul appel', async () => {
    const orders = new FakeOrders();
    orders.pages.push({ rows: [row('a')], nextCursor: null, total: 320 });
    const harness = await open('/commandes?clientele=pro&page=3', orders);
    expect(orders.calls.at(-1)).toEqual({
      clientele: 'pro',
      hideCancelled: true,
      page: 1,
      limit: 150,
    });
    expect(root(harness).querySelector('fold-paginator')).toBeNull();
  });

  it('« Voir les suivantes » ajoute la tranche sous les autres, et l’adresse la dit', async () => {
    const orders = new FakeOrders();
    orders.pages.push(
      { rows: [row('a')], nextCursor: null, total: 120 },
      // Une commande passée entre-temps a décalé la tranche : « a » y revient.
      { rows: [row('a'), row('b')], nextCursor: null, total: 120 },
    );
    const harness = await open('/commandes?method=pickup', orders);
    root(harness).querySelector<HTMLButtonElement>('[data-show-more]')?.click();
    await settle(harness);
    const url = TestBed.inject(Router).url;
    expect(url).toContain('method=pickup');
    expect(url).toContain('page=2');
    expect(orders.calls.at(-1)).toEqual({
      method: 'pickup',
      hideCancelled: true,
      page: 2,
      limit: 50,
    });
    const text = root(harness).textContent ?? '';
    expect(text.split('CMD-a')).toHaveLength(2);
    expect(text).toContain('CMD-b');
  });

  it('approcher du bas charge la suite, sans clic', async () => {
    const orders = new FakeOrders();
    orders.pages.push(
      { rows: [row('a')], nextCursor: null, total: 120 },
      { rows: [row('b')], nextCursor: null, total: 120 },
    );
    const harness = await open('/commandes', orders);
    // Le tableau défile dans le corps : l'événement ne remonte pas.
    root(harness).querySelector('app-orders-table')?.dispatchEvent(new Event('scroll'));
    await settle(harness);
    expect(root(harness).textContent).toContain('CMD-b');
  });

  it('une suite en échec garde la liste, le dit, et le bouton la reprend', async () => {
    const orders = new FakeOrders();
    orders.pages.push({ rows: [row('a')], nextCursor: null, total: 120 }, new Error('réseau'), {
      rows: [row('a'), row('b')],
      nextCursor: null,
      total: 120,
    });
    const harness = await open('/commandes', orders);
    const more = (): void =>
      root(harness).querySelector<HTMLButtonElement>('[data-show-more]')?.click();
    more();
    await settle(harness);
    expect(root(harness).querySelector('[data-extend-failed]')).not.toBeNull();
    expect(root(harness).textContent).toContain('CMD-a');
    more();
    await settle(harness);
    expect(root(harness).querySelector('[data-extend-failed]')).toBeNull();
    expect(root(harness).textContent).toContain('CMD-b');
  });

  it('un filtre posé ramène à la page 1', async () => {
    const orders = new FakeOrders();
    orders.pages.push({ rows: [row('a')], nextCursor: null, total: 120 });
    const harness = await open('/commandes?page=2', orders);
    emit(harness, 'status', 'selectionChange', 'placed');
    await settle(harness);
    expect(TestBed.inject(Router).url).not.toContain('page=');
    expect(orders.calls.at(-1)).toEqual({
      status: 'placed',
      hideCancelled: true,
      page: 1,
      limit: 50,
    });
  });

  it('rien à ajouter quand tout tient en une tranche', async () => {
    const orders = new FakeOrders();
    orders.pages.push({ rows: [row('a')], nextCursor: null, total: 1 });
    const harness = await open('/commandes', orders);
    expect(root(harness).textContent).toContain('CMD-a');
    expect(root(harness).querySelector('[data-show-more]')).toBeNull();
  });

  it('une adresse au-delà de la liste se recale sur ce qui existe', async () => {
    const orders = new FakeOrders();
    orders.pages.push(
      { rows: [row('z')], nextCursor: null, total: 60 },
      { rows: [row('z')], nextCursor: null, total: 60 },
    );
    const harness = await open('/commandes?page=9', orders);
    expect(TestBed.inject(Router).url).toBe('/commandes?page=2');
    expect(orders.calls.at(-1)).toEqual({ hideCancelled: true, page: 1, limit: 100 });
    expect(root(harness).textContent).toContain('CMD-z');
  });

  it('un premier chargement en échec est un état vide en alerte, avec Réessayer', async () => {
    const orders = new FakeOrders();
    orders.pages.push(new Error('réseau'));
    const harness = await open('/commandes', orders);
    expect(root(harness).querySelector('fold-empty-state')?.getAttribute('tone')).toBe('alert');
  });

  it('ouvre une commande en disant au détail qu’on vient de la liste', async () => {
    const orders = new FakeOrders();
    orders.pages.push({ rows: [row('a')], nextCursor: null, total: 1 });
    const harness = await open('/commandes?clientele=pro', orders);
    const table = harness.fixture.debugElement.query(By.css('app-orders-table'));
    (table.componentInstance as { opened: { emit(r: AdminOrderRow): void } }).opened.emit(row('a'));
    await settle(harness);
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/commandes/a');
    expect(router.lastSuccessfulNavigation()?.extras.state).toEqual({ [FROM_ORDER_LIST]: true });
  });

  it("l'onglet des tentatives abandonnées s'écrit en `view` et part au serveur", async () => {
    const orders = new FakeOrders();
    const harness = await open('/commandes?method=pickup', orders);
    const tabs = harness.fixture.debugElement.query(By.css('[data-tabs="view"]'));
    // `activeKey` est un modèle : l'écrire émet `activeKeyChange`, comme un clic.
    (tabs.componentInstance as { activeKey: { set(k: string): void } }).activeKey.set(
      'abandoned_attempts',
    );
    await settle(harness);
    expect(TestBed.inject(Router).url).toContain('view=abandoned_attempts');
    expect(orders.calls.at(-1)).toEqual({
      view: 'abandoned_attempts',
      method: 'pickup',
      page: 1,
      limit: 50,
    });
  });

  it('l’onglet « Brouillons » quitte les filtres, et ne demande aucune commande', async () => {
    const orders = new FakeOrders();
    const harness = await open('/commandes?method=pickup', orders);
    const before = orders.calls.length;
    const tabs = harness.fixture.debugElement.query(By.css('[data-tabs="view"]'));
    (tabs.componentInstance as { activeKey: { set(k: string): void } }).activeKey.set('drafts');
    await settle(harness);

    expect(TestBed.inject(Router).url).toBe('/commandes?view=drafts');
    expect(root(harness).querySelector('app-order-drafts-list')).not.toBeNull();
    expect(root(harness).querySelector('[data-filter="q"]')).toBeNull();
    expect(orders.calls.length).toBe(before);
  });

  it('l’onglet « Paniers en cours » quitte les filtres, et ne demande aucune commande', async () => {
    const orders = new FakeOrders();
    const harness = await open('/commandes?method=pickup', orders);
    const before = orders.calls.length;
    const tabs = harness.fixture.debugElement.query(By.css('[data-tabs="view"]'));
    (tabs.componentInstance as { activeKey: { set(k: string): void } }).activeKey.set('open_carts');
    await settle(harness);

    expect(TestBed.inject(Router).url).toBe('/commandes?view=open_carts');
    expect(root(harness).querySelector('app-open-shop-carts-list')).not.toBeNull();
    expect(root(harness).querySelector('[data-filter="q"]')).toBeNull();
    expect(orders.calls.length).toBe(before);
  });

  it('la pastille « Paniers en cours » compte les paniers, et se tait à zéro', async () => {
    const badgeOf = (harness: RouterTestingHarness) =>
      (
        harness.fixture.debugElement.query(By.css('[data-tabs="view"]')).componentInstance as {
          tabs: () => readonly { key: string; badge?: number | null }[];
        }
      )
        .tabs()
        .find((tab) => tab.key === 'open_carts')?.badge ?? null;

    expect(badgeOf(await open('/commandes', new FakeOrders(), [{}, {}, {}]))).toBe(3);
    TestBed.resetTestingModule();
    expect(badgeOf(await open('/commandes', new FakeOrders()))).toBeNull();
  });

  it('dit son propre vide, et « Retirer les filtres » garde l’onglet', async () => {
    const orders = new FakeOrders();
    const harness = await open('/commandes?view=abandoned_attempts&method=pickup', orders);
    expect(root(harness).textContent).toContain('Aucune tentative ne correspond');
    (root(harness).querySelector('[data-clear-filters]') as HTMLButtonElement).click();
    await settle(harness);
    expect(TestBed.inject(Router).url).toBe('/commandes?view=abandoned_attempts');
    expect(root(harness).textContent).toContain('Aucune tentative abandonnée');
  });

  it('la liste par défaut ne demande pas de vue', async () => {
    const orders = new FakeOrders();
    await open('/commandes?view=nimporte', orders);
    expect(orders.calls.at(-1)).toEqual({ hideCancelled: true, page: 1, limit: 50 });
  });
});

/**
 * Les onglets de rattrapage (`plan-rattrapages-dans-commandes.md`, lot R3) :
 * ils n'existent qu'avec le droit de lire les rattrapages, et portent leur
 * compte dans leur pastille.
 */
describe('OrdersListPage — les onglets de rattrapage', () => {
  const adjustments = (unconfirmed: number, pending: number): Provider => ({
    provide: AccountingAdjustmentsService,
    useValue: {
      unconfirmedDeliveries: () =>
        Promise.resolve({
          before: '2026-12-06',
          orders: Array.from({ length: unconfirmed }, (_, index) => ({ orderId: `o${index}` })),
        }),
      proposals: (query: { status: string }) =>
        Promise.resolve({ total: query.status === 'pending' ? pending : 0, proposals: [] }),
    },
  });
  const allowed = (permissions: readonly string[]): Provider => ({
    provide: PermissionsStore,
    useValue: { can: (permission: string) => permissions.includes(permission) },
  });
  const tabs = (harness: RouterTestingHarness): string =>
    root(harness).querySelector('[data-tabs="view"]')?.textContent ?? '';

  it('avec le droit, « À constater » et « Rattrapages à valider » portent leur compte', async () => {
    const harness = await open(
      '/commandes',
      new FakeOrders(),
      [],
      [adjustments(7, 2), allowed(['b2b_accounting_adjustments:read'])],
    );
    expect(tabs(harness)).toMatch(/À constater\s*7/);
    expect(tabs(harness)).toMatch(/Rattrapages à valider\s*2/);
  });

  it('sans le droit, ni les onglets ni leurs lectures', async () => {
    let reads = 0;
    const harness = await open(
      '/commandes',
      new FakeOrders(),
      [],
      [
        {
          provide: AccountingAdjustmentsService,
          useValue: {
            unconfirmedDeliveries: () => {
              reads += 1;
              return Promise.resolve({ before: '', orders: [] });
            },
            proposals: () => {
              reads += 1;
              return Promise.resolve({ total: 0, proposals: [] });
            },
          },
        },
        allowed([]),
      ],
    );
    expect(tabs(harness)).not.toContain('À constater');
    expect(tabs(harness)).not.toContain('À pointer');
    expect(reads).toBe(0);
  });

  it('« À pointer » demande le droit comptable en plus de celui des rattrapages', async () => {
    const rights = ['b2b_accounting_adjustments:read'];
    const without = await open(
      '/commandes',
      new FakeOrders(),
      [],
      [adjustments(0, 0), allowed(rights)],
    );
    expect(tabs(without)).not.toContain('À pointer');

    TestBed.resetTestingModule();
    const granted = await open(
      '/commandes',
      new FakeOrders(),
      [],
      [adjustments(0, 0), allowed([...rights, 'b2b_accounting:read'])],
    );
    expect(tabs(granted)).toContain('À pointer');
  });

  it('« À constater » ne lit pas la liste des commandes', async () => {
    const orders = new FakeOrders();
    const harness = await open(
      '/commandes/a-constater',
      orders,
      [],
      [adjustments(0, 0), allowed(['b2b_accounting_adjustments:read'])],
    );
    expect(orders.calls).toEqual([]);
    expect(root(harness).querySelector('app-to-confirm-view')).not.toBeNull();
  });
});
