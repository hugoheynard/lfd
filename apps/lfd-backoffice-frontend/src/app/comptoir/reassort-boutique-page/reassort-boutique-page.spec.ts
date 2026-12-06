import { provideRouter } from '@angular/router';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import type {
  ResupplyArticleView,
  ResupplyReceiptLineView,
  ResupplyReceiptView,
  ResupplyReceptionView,
  StaffPermission,
  UnorderedReceiptLineView,
} from '@lfd/backoffice-contracts';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FakeTemplatesService } from '../resupply-templates/resupply-template.testing';
import { ResupplyTemplatesService } from '../resupply-templates/resupply-templates.service';

// jsdom n'a pas `matchMedia` : la table le lit pour la saisie mobile (2026-10-28).
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

import { PermissionsStore } from '../../auth/permissions.store';
import type { CounterPlace } from '../../handover-shop/handover-queue';
import { HandoverQueueStore } from '../../handover-shop/handover-queue.store';
import { parisToday } from '../../shared/paris-today';
import { ReassortBoutiquePage } from './reassort-boutique-page';
import { ResupplyReceiptsService } from './resupply-receipts.service';
import { SiteResuppliesService } from './site-resupplies.service';
import { SiteStockAlertsService } from './site-stock-alerts.service';
import { ResupplyStockTable } from './resupply-stock-table/resupply-stock-table';
import { FakeAlerts, FakeResupplies } from './resupply-stock.testing';

/**
 * Le réassort boutique (J1, refait au lot R2 le 2026-10-21) : un point de
 * retrait, une journée, un reçu par réassort réceptionné d'un geste, le
 * réassort sans commande, et le stock estimé, somme des reçus — aucune
 * colonne « commandé ».
 */
const TODAY = parisToday();
const VILLAGE: CounterPlace = { id: 'site_v', label: 'Village' };
const LABO: CounterPlace = { id: 'site_l', label: 'Labo' };

/** La bande du comptoir, doublée : le point ouvert et la lecture des sites. */
function counter(initial: CounterPlace | null = VILLAGE) {
  return {
    activePlace: signal<CounterPlace | null>(initial),
    placesLoaded: signal(true),
    day: signal(TODAY),
  };
}

const ARTICLES: readonly ResupplyArticleView[] = [
  {
    sku: 'CRO',
    name: 'Croissant',
    categoryId: 'fam_morning',
    categoryName: 'Viennoiseries',
    family: { id: 'fam_morning', name: 'Viennoiseries', position: 0 },
    saleUnit: 'piece' as const,
    internal: false,
  },
  {
    sku: 'PAC',
    name: 'Pain au chocolat',
    categoryId: 'fam_morning',
    categoryName: 'Viennoiseries',
    family: { id: 'fam_morning', name: 'Viennoiseries', position: 0 },
    saleUnit: 'piece',
    internal: false,
  },
];

/**
 * Un serveur en mémoire : les gestes changent ce que la lecture rend. Le
 * stock est la somme des reçus, comme côté serveur (lot R2).
 */
class FakeReceipts {
  readonly calls: string[] = [];
  unordered: UnorderedReceiptLineView[] = [];
  receptions: ResupplyReceptionView[] = [];
  failRead = false;

  articles(): Promise<readonly ResupplyArticleView[]> {
    return Promise.resolve(ARTICLES);
  }
  read(siteId: string, day: string): Promise<ResupplyReceiptView> {
    this.calls.push(`read ${siteId} ${day}`);
    if (this.failRead) {
      return Promise.reject(new Error('hors ligne'));
    }
    return Promise.resolve({
      siteId,
      serviceDay: day,
      receptions: this.receptions,
      unordered: { lines: this.unordered, updatedAt: null, updatedBy: null },
      stock: this.stock(),
      immediateWithoutStock: false,
    });
  }
  receiveResupply(_site: string, resupplyId: string): Promise<void> {
    this.calls.push(`receive-resupply ${resupplyId}`);
    this.receptions = this.receptions.map((r) =>
      r.resupplyId === resupplyId
        ? {
            ...r,
            status: 'received',
            receivedAt: '2026-01-02T08:30:00.000Z',
            receivedBy: 'Lou',
            lines: r.lines.map((l) => ({ ...l, receivedQuantity: l.expectedQuantity })),
          }
        : r,
    );
    return Promise.resolve();
  }
  correctReceived(_site: string, resupplyId: string, sku: string, quantity: number): Promise<void> {
    this.calls.push(`correct-received ${resupplyId} ${sku} ${String(quantity)}`);
    this.receptions = this.receptions.map((r) =>
      r.resupplyId === resupplyId
        ? {
            ...r,
            lines: r.lines.map((l) => (l.sku === sku ? { ...l, receivedQuantity: quantity } : l)),
          }
        : r,
    );
    return Promise.resolve();
  }
  receive(_site: string, _day: string, sku: string, quantity: number): Promise<void> {
    this.calls.push(`receive ${sku} ${String(quantity)}`);
    const label = ARTICLES.find((a) => a.sku === sku)?.name ?? sku;
    this.unordered = [
      ...this.unordered,
      { sku, label, receivedQuantity: quantity, saleUnit: 'piece' as const },
    ];
    return Promise.resolve();
  }
  correct(_site: string, _day: string, sku: string, quantity: number): Promise<void> {
    this.calls.push(`correct ${sku} ${String(quantity)}`);
    this.unordered = this.unordered.map((l) =>
      l.sku === sku ? { ...l, receivedQuantity: quantity } : l,
    );
    return Promise.resolve();
  }
  withdraw(_site: string, _day: string, sku: string): Promise<void> {
    this.calls.push(`withdraw ${sku}`);
    this.unordered = this.unordered.filter((l) => l.sku !== sku);
    return Promise.resolve();
  }

  private stock(): ResupplyReceiptLineView[] {
    const totals = new Map<string, ResupplyReceiptLineView>();
    const received = [
      ...this.receptions.flatMap((r) =>
        r.lines.flatMap((l) =>
          l.receivedQuantity === null ? [] : [{ ...l, receivedQuantity: l.receivedQuantity }],
        ),
      ),
      ...this.unordered,
    ];
    for (const line of received) {
      const sum = (totals.get(line.sku)?.receivedQuantity ?? 0) + line.receivedQuantity;
      totals.set(line.sku, {
        sku: line.sku,
        label: line.label,
        receivedQuantity: sum,
        estimatedStock: sum,
        saleUnit: line.saleUnit,
      });
    }
    return [...totals.values()];
  }
}

/** Un réassort envoyé, attendu. */
function expected(resupplyId: string, quantity: number): ResupplyReceptionView {
  return {
    resupplyId,
    target: 'asap',
    origin: 'counter',
    name: null,
    placedAt: '2026-01-02T07:00:00.000Z',
    placedBy: 'Max',
    status: 'expected',
    arrivedAt: null,
    arrivedBy: null,
    launchedAt: null,
    launchedBy: null,
    departedAt: null,
    departedBy: null,
    receivedAt: null,
    receivedBy: null,
    lines: [
      {
        sku: 'CRO',
        label: 'Croissant',
        expectedQuantity: quantity,
        receivedQuantity: null,
        saleUnit: 'piece' as const,
      },
    ],
  };
}

/** Le chargement enchaîne deux lectures : on laisse passer les tâches en attente. */
async function settle(fixture: ComponentFixture<ReassortBoutiquePage>): Promise<void> {
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  fixture.detectChanges();
}

async function mount(
  permissions: readonly StaffPermission[],
  api = new FakeReceipts(),
  band = counter(),
  alerts = new FakeAlerts(),
  resupplies = new FakeResupplies(),
): Promise<{
  fixture: ComponentFixture<ReassortBoutiquePage>;
  api: FakeReceipts;
  band: ReturnType<typeof counter>;
  alerts: FakeAlerts;
  resupplies: FakeResupplies;
}> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ReassortBoutiquePage],
    providers: [
      provideRouter([]),
      { provide: ResupplyReceiptsService, useValue: api },
      { provide: SiteResuppliesService, useValue: resupplies },
      { provide: SiteStockAlertsService, useValue: alerts },
      { provide: ResupplyTemplatesService, useValue: new FakeTemplatesService() },
      { provide: HandoverQueueStore, useValue: band },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(ReassortBoutiquePage);
  await settle(fixture);
  return { fixture, api, band, alerts, resupplies };
}

const root = (fixture: ComponentFixture<ReassortBoutiquePage>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

function clickOn(fixture: ComponentFixture<ReassortBoutiquePage>, selector: string): void {
  const button = root(fixture).querySelector<HTMLButtonElement>(selector);
  if (button === null) {
    throw new Error(`bouton absent : ${selector}`);
  }
  button.click();
}

describe('ReassortBoutiquePage', () => {
  it('ouvre les modèles de réassort à qui peut les lire, et à lui seul', async () => {
    const reader = await mount(['handover_counter:read', 'resupply_templates:read']);
    const link = root(reader.fixture).querySelector('[data-templates-link]');
    expect(link?.getAttribute('href')).toBe('/comptoir/modeles-reassort');

    const other = await mount(['handover_counter:read']);
    expect(root(other.fixture).querySelector('[data-templates-link]')).toBeNull();
  });

  it('lit le point ouvert dans la bande pour aujourd’hui, et montre tous les produits', async () => {
    const { fixture, api } = await mount(['handover_counter:read']);

    expect(api.calls).toEqual([`read site_v ${parisToday()}`]);
    expect(root(fixture).querySelectorAll('[data-resupply-row]').length).toBe(ARTICLES.length);
    // Rien à réceptionner : pas de carte en tête.
    expect(root(fixture).querySelector('app-resupply-receptions-card')).toBeNull();
  });

  it('montre le stock du jour, somme des reçus, sans colonne « commandé »', async () => {
    const api = new FakeReceipts();
    api.unordered = [
      { sku: 'CRO', label: 'Croissant', receivedQuantity: 2, saleUnit: 'piece' as const },
    ];
    api.receptions = [{ ...expected('r1', 12) }];
    await api.receiveResupply('site_v', 'r1');
    const { fixture } = await mount(['handover_counter:read'], api);

    const row = root(fixture).querySelector('[data-resupply-row="CRO"]')?.closest('tr');
    expect(row?.textContent).toContain('Croissant');
    expect(row?.querySelector('[data-resupply-stock]')?.textContent?.trim()).toBe('14');
    expect(root(fixture).querySelector('thead')?.textContent).not.toContain('ommandé');
  });

  it('met les réassorts à réceptionner EN TÊTE, et réceptionne d’un geste', async () => {
    const api = new FakeReceipts();
    api.receptions = [expected('r1', 12)];
    const { fixture } = await mount(['handover_counter:read', 'handover_counter:write'], api);
    const cards = root(fixture).querySelector('.cards');

    expect(cards?.firstElementChild?.tagName.toLowerCase()).toBe('app-resupply-receptions-card');
    clickOn(fixture, '[data-resupply-reception="r1"] [data-resupply-receive]');
    await settle(fixture);

    expect(api.calls.filter((c) => !c.startsWith('read'))).toEqual(['receive-resupply r1']);
    expect(root(fixture).querySelector('[data-resupply-stock="CRO"]')?.textContent).toContain('12');
  });

  it('en lecture seule, ni « Réceptionner » ni geste sur la table', async () => {
    const api = new FakeReceipts();
    api.receptions = [expected('r1', 12)];
    const { fixture } = await mount(['handover_counter:read'], api);

    expect(root(fixture).querySelector('[data-resupply-receive]')).toBeNull();
    expect(root(fixture).querySelector('[data-resupply-state]')).toBeNull();
  });

  it('suit le point de la bande, sans titre à elle : l’onglet le nomme déjà', async () => {
    const { fixture, api, band } = await mount(['handover_counter:read']);

    band.activePlace.set(LABO);
    await settle(fixture);

    expect(api.calls).toEqual([`read site_v ${parisToday()}`, `read site_l ${parisToday()}`]);
    expect(root(fixture).textContent).not.toContain('Réassort Labo');
    expect(root(fixture).querySelector('fold-listbox')).toBeNull();
  });

  it('suit la journée de la bande : ses flèches relisent la liste', async () => {
    const { fixture, api, band } = await mount(['handover_counter:read']);

    band.day.set('2026-01-03');
    await settle(fixture);

    expect(api.calls).toEqual([`read site_v ${TODAY}`, 'read site_v 2026-01-03']);
    expect(root(fixture).querySelector('input[type="date"]')).toBeNull();
  });

  it('sans point ouvert, invite à en choisir un dans le bandeau', async () => {
    const { fixture, api } = await mount(
      ['handover_counter:read'],
      new FakeReceipts(),
      counter(null),
    );

    expect(api.calls).toEqual([]);
    expect(root(fixture).querySelector('[data-resupply-no-place]')?.textContent).toContain(
      'bandeau du comptoir',
    );
  });

  it('dit l’échec de chargement par un état fold', async () => {
    const api = new FakeReceipts();
    api.failRead = true;
    const { fixture } = await mount(['handover_counter:read'], api);

    expect(root(fixture).querySelector('fold-empty-state')?.textContent).toContain(
      'Impossible de charger le réassort',
    );
  });

  it('relit les alertes et la demande en cours avec la liste, et après une réception', async () => {
    const api = new FakeReceipts();
    api.receptions = [expected('r1', 12)];
    const alerts = new FakeAlerts();
    await alerts.declare('site_v', 'PAC', 'out_of_stock');
    const { fixture } = await mount(
      ['handover_counter:read', 'handover_counter:write'],
      api,
      counter(),
      alerts,
    );

    expect(alerts.listed).toEqual(['site_v']);
    expect(
      root(fixture).querySelector('[data-resupply-row]')?.getAttribute('data-resupply-row'),
    ).toBe('PAC');
    clickOn(fixture, '[data-resupply-reception="r1"] [data-resupply-receive]');
    await settle(fixture);
    expect(alerts.listed).toEqual(['site_v', 'site_v']);
  });

  /**
   * Régression (audit du 2026-11-03) : changer de point ou de jour repassait
   * la page en « chargement » et démontait la table — recherche, visée et
   * saisie en cours perdues à chaque flèche du bandeau.
   */
  it('garde la table, sa recherche et sa visée quand la journée change', async () => {
    const { fixture, band } = await mount(['handover_counter:read', 'handover_counter:write']);
    const before = fixture.debugElement.query(By.directive(ResupplyStockTable))
      .componentInstance as ResupplyStockTable;
    before['query'].set('crois');
    before['chooseTarget']('asap');

    band.day.set('2026-01-03');
    fixture.detectChanges();
    expect(root(fixture).querySelector('fold-loading')).toBeNull();
    await settle(fixture);

    const after = fixture.debugElement.query(By.directive(ResupplyStockTable))
      .componentInstance as ResupplyStockTable;
    expect(after).toBe(before);
    expect(after['query']()).toBe('crois');
    expect(after['target']()).toBe('asap');
  });
});
