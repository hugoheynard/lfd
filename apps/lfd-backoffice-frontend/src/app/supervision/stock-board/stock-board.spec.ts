import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { DayStockOverviewView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { type ColumnState, FAILED, LOADING, ready } from '../column-state';
import { StockBoard } from './stock-board';

/** L'onglet Stock de la Supervision (lot S1) : il lit, il n'agit pas. */
const VIEW: DayStockOverviewView = {
  serviceDay: '2026-01-03',
  sites: [
    {
      siteId: 'village',
      siteLabel: 'Val Village',
      resupplies: [
        {
          resupplyId: 'r1',
          name: 'Vitrine du matin',
          target: 'tomorrow',
          origin: 'bakehouse',
          state: 'frozen',
          pieces: 14,
          weightGrams: 0,
        },
        {
          resupplyId: 'r2',
          name: null,
          target: 'asap',
          origin: 'counter',
          state: 'received',
          pieces: 6,
          weightGrams: 0,
        },
      ],
      products: [
        {
          sku: 'TAR',
          label: 'Tartelette',
          stock: 0,
          alert: 'out_of_stock',
          expected: 0,
          saleUnit: 'piece' as const,
        },
        {
          sku: 'CRO',
          label: 'Croissant',
          stock: 6,
          alert: null,
          expected: 10,
          saleUnit: 'piece' as const,
        },
      ],
    },
    { siteId: 'labo', siteLabel: null, resupplies: [], products: [] },
  ],
};

function mount(
  state: ColumnState<DayStockOverviewView>,
  permissions: readonly StaffPermission[] = [],
) {
  const granted = signal(permissions);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [StockBoard],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => granted().includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(StockBoard);
  fixture.componentRef.setInput('state', state);
  let retried = 0;
  fixture.componentInstance.retry.subscribe(() => (retried += 1));
  fixture.detectChanges();
  return { root: fixture.nativeElement as HTMLElement, retried: () => retried };
}

describe('StockBoard', () => {
  it('rend une carte par point : réassorts (nom, visée, origine, état), puis les produits', () => {
    const { root } = mount(ready(VIEW));

    const village = root.querySelector('[data-stock-site="village"]');
    const first = village?.querySelector('[data-stock-resupply="r1"]')?.textContent ?? '';
    expect(first).toContain('Vitrine du matin');
    expect(first).toContain('Pour demain');
    expect(first).toContain('Fournil');
    expect(first).toContain('Figé au plan');
    expect(village?.querySelector('[data-stock-resupply="r2"]')?.textContent).toContain(
      'Réceptionné',
    );
    const rows = [...(village?.querySelectorAll('[data-stock-product]') ?? [])];
    expect(rows.map((row) => row.getAttribute('data-stock-product'))).toEqual(['TAR', 'CRO']);
    expect(rows[0]?.textContent).toContain('Rupture');
    expect(rows[1]?.textContent).toContain('10');
  });

  it('dit le point vide, et nomme par son identifiant un point que la table ne connaît plus', () => {
    const { root } = mount(ready(VIEW));

    const labo = root.querySelector('[data-stock-site="labo"]');
    expect(labo?.querySelector('[data-stock-site-empty]')).not.toBeNull();
    expect(labo?.textContent).toContain('labo');
  });

  it('ne propose aucun geste ; le renvoi au réassort suit le droit de Prod manager', () => {
    expect(mount(ready(VIEW)).root.querySelector('[data-stock-open]')).toBeNull();
    const { root } = mount(ready(VIEW), ['production_plan:read']);

    expect(root.querySelector('[data-stock-open]')?.getAttribute('href')).toBe(
      '/prod-manager/reassorts',
    );
    expect(root.querySelectorAll('button')).toHaveLength(0);
  });

  it('passe par les états fold : chargement, échec réessayable, vide', () => {
    expect(mount(LOADING).root.querySelector('fold-loading')).not.toBeNull();
    const failed = mount(FAILED);
    failed.root.querySelector<HTMLButtonElement>('fold-empty-state button')?.click();
    expect(failed.retried()).toBe(1);
    const empty = mount(ready({ serviceDay: '2026-01-03', sites: [] }));
    expect(empty.root.querySelector('[data-stock-empty]')).not.toBeNull();
  });

  it("garde le stock à l'écran quand une relecture échoue, et le dit", () => {
    const { root } = mount({ status: 'ready', data: VIEW, stale: true });

    expect(root.querySelector('[data-stock-stale]')).not.toBeNull();
    expect(root.querySelector('[data-stock-site="village"]')).not.toBeNull();
  });

  /** R4d : « lancé » et « parti » ont leur mot, entre « figé » et « arrivé ». */
  it('dit « Lancé » et « Parti » pour un réassort « au plus tôt » en route', () => {
    const inFlight: DayStockOverviewView = {
      ...VIEW,
      sites: [
        {
          siteId: 'village',
          siteLabel: 'Val Village',
          products: [],
          resupplies: [
            {
              resupplyId: 'r3',
              name: null,
              target: 'asap',
              origin: 'counter',
              state: 'launched',
              pieces: 4,
              weightGrams: 0,
            },
            {
              resupplyId: 'r4',
              name: null,
              target: 'asap',
              origin: 'counter',
              state: 'departed',
              pieces: 2,
              weightGrams: 0,
            },
          ],
        },
      ],
    };
    const { root } = mount(ready(inFlight));

    expect(root.querySelector('[data-stock-resupply-state="launched"]')?.textContent).toContain(
      'Lancé',
    );
    expect(root.querySelector('[data-stock-resupply-state="departed"]')?.textContent).toContain(
      'Parti',
    );
  });

  it('dit le poids à part des pièces, en kilos, et le stock d’un article au poids « 3,75 kg » (L2b-4)', () => {
    const weighed: DayStockOverviewView = {
      ...VIEW,
      sites: [
        {
          siteId: 'village',
          siteLabel: 'Val Village',
          resupplies: [
            {
              resupplyId: 'r5',
              name: null,
              target: 'asap',
              origin: 'counter',
              state: 'sent',
              pieces: 12,
              weightGrams: 1250,
            },
            {
              resupplyId: 'r6',
              name: null,
              target: 'asap',
              origin: 'counter',
              state: 'sent',
              pieces: 0,
              weightGrams: 2000,
            },
          ],
          products: [
            {
              sku: 'GRA',
              label: 'Gravlax',
              stock: 3750,
              alert: null,
              expected: 1250,
              saleUnit: 'weight',
            },
            {
              sku: 'CRO',
              label: 'Croissant',
              stock: 6,
              alert: null,
              expected: 0,
              saleUnit: 'piece',
            },
          ],
        },
      ],
    };
    const { root } = mount(ready(weighed));

    const mixed = root.querySelector('[data-stock-resupply="r5"]')?.textContent ?? '';
    expect(mixed).toContain('12 pièces · 1,25 kg');
    expect(mixed).not.toContain('1262');
    const weightOnly = root.querySelector('[data-stock-resupply="r6"]')?.textContent ?? '';
    expect(weightOnly).toContain('2 kg');
    expect(weightOnly).not.toContain('pièces');
    const gravlax = root.querySelector('[data-stock-product="GRA"]')?.textContent ?? '';
    expect(gravlax).toContain('3,75 kg');
    expect(gravlax).toContain('1,25 kg');
    expect(gravlax).not.toContain('3750');
    const croissant = root.querySelector('[data-stock-product="CRO"]')?.textContent ?? '';
    expect(croissant).toContain('6');
    expect(croissant).not.toContain('kg');
  });
});
