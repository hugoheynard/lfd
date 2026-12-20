import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  InHouseOrderView,
  InHousePointageView,
  PointInHouseOrdersPayload,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { InHousePointageService } from '../../in-house-pointage.service';
import { InHouseTab, inHouseCardsOf, monthTitle } from './in-house-tab';

/**
 * Ce que ces cas tiennent : un restaurant par carte, ses commandes avec leur
 * valeur et leurs écarts ; « Pointer » n'est offert qu'à une commande sans
 * écart, « Retirer le pointage » à une pointée ; la recherche filtre les restaurants ;
 * pas de « Constater l'annulation ». Des jours seulement affichés.
 */

const WRITER: readonly StaffPermission[] = [
  'b2b_accounting_adjustments:read',
  'b2b_accounting_adjustments:write',
];

const order = (over: Partial<InHouseOrderView> = {}): InHouseOrderView => ({
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0101',
  companyId: 'co_resto',
  servedOn: '2026-11-12',
  receivedOn: '2026-11-12',
  settledOn: null,
  totalCents: 0,
  gaps: [],
  heldForPointage: false,
  pointage: null,
  draftGestures: [],
  offeredValueCents: 3_600,
  offeredVatCents: 188,
  offeredVatByRate: [{ rate: 5.5, vatCents: 188 }],
  ...over,
});

const VIEW: InHousePointageView = {
  month: '2026-11',
  restaurants: [
    {
      companyId: 'co_resto',
      legalName: 'Bistrot SAS',
      tradeName: 'Le Bistrot',
      toPoint: 2,
      orders: [
        order(),
        order({
          orderId: 'ord_2',
          orderNumber: 'CMD-2026-0102',
          receivedOn: null,
          gaps: ['delivery_unknown'],
        }),
        order({
          orderId: 'ord_3',
          orderNumber: 'CMD-2026-0103',
          pointage: { pointedAt: '2026-11-20T10:00:00.000Z', pointedByStaffId: 's_1', note: '' },
        }),
      ],
      monthValue: { htCents: 10_236, vatByRate: [{ rate: 5.5, vatCents: 564 }], ttcCents: 10_800 },
    },
  ],
};

interface Calls {
  readonly points: { month: string; restaurant: string; payload: PointInHouseOrdersPayload }[];
  readonly retracts: string[];
}

async function render(view: InHousePointageView = VIEW) {
  const calls: Calls = { points: [], retracts: [] };
  TestBed.configureTestingModule({
    imports: [InHouseTab],
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => WRITER.includes(p) } },
      { provide: FoldPanelHostService, useValue: { open: () => undefined } },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
      {
        provide: InHousePointageService,
        useValue: {
          month: () => Promise.resolve(view),
          point: (month: string, restaurant: string, payload: PointInHouseOrdersPayload) => {
            calls.points.push({ month, restaurant, payload });
            return Promise.resolve();
          },
        },
      },
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          retractPointage: (orderId: string) => {
            calls.retracts.push(orderId);
            return Promise.resolve();
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(InHouseTab);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  return { page, fixture, calls };
}

describe('InHouseTab', () => {
  it('range les commandes sous leur restaurant, avec leur valeur et leurs écarts', async () => {
    const { page } = await render();

    expect(page.querySelector('[data-restaurant="co_resto"]')?.textContent).toContain('Le Bistrot');
    expect(page.textContent).toContain('2 commandes à pointer');
    expect(page.textContent).toContain('36,00');
    expect(page.textContent).toContain('Aucune date de livraison');
    expect(page.textContent).toContain('pas remise');
  });

  it('écrit le total du mois du restaurant : HT, TVA par taux, TTC', async () => {
    const { page } = await render();

    const value = page.querySelector('[data-restaurant-value="co_resto"]')?.textContent ?? '';
    expect(value).toContain('102,36');
    expect(value).toContain('TVA 5,5 %');
    expect(value).toContain('5,64');
    expect(value).toContain('108,00');
  });

  it('« Exporter le mois » n’est offert que s’il y a un restaurant', async () => {
    expect((await render()).page.querySelector('[data-export-month]')?.textContent).toContain(
      'Exporter le mois',
    );
    TestBed.resetTestingModule();
    const { page } = await render({ month: '2026-11', restaurants: [] });
    expect(page.querySelector('[data-export-month]')).toBeNull();
  });

  it('« Pointer » seulement sans écart, « Retirer le pointage » sur une pointée, jamais l’annulation', async () => {
    const { page } = await render();

    expect(page.querySelector('[data-point-order="ord_1"]')).not.toBeNull();
    expect(page.querySelector('[data-point-order="ord_2"]')).toBeNull();
    expect(page.querySelector('[data-retract-order="ord_3"]')).not.toBeNull();
    expect(page.querySelector('[data-propose-cancellation]')).toBeNull();
  });

  it('pointe une commande du restaurant, dans le mois affiché', async () => {
    const { page, fixture, calls } = await render();

    page.querySelector<HTMLButtonElement>('[data-point-order="ord_1"]')?.click();
    await fixture.whenStable();

    expect(calls.points).toEqual([
      expect.objectContaining({
        restaurant: 'co_resto',
        payload: { orderIds: ['ord_1'], note: '' },
      }),
    ]);
  });

  it('dépointe par la route commune', async () => {
    const { page, fixture, calls } = await render();

    page.querySelector<HTMLButtonElement>('[data-retract-order="ord_3"]')?.click();
    await fixture.whenStable();

    expect(calls.retracts).toEqual(['ord_3']);
  });

  it('un mois sans commande de restaurant le dit', async () => {
    const { page } = await render({ month: '2026-11', restaurants: [] });

    expect(page.textContent).toContain('Aucune commande de restaurant ce mois-ci');
  });
});

describe('inHouseCardsOf', () => {
  it('filtre par l’enseigne ou la raison sociale, et ne propose que les commandes sans écart', () => {
    expect(inHouseCardsOf(VIEW, 'bistrot sas').map((card) => card.title)).toEqual(['Le Bistrot']);
    expect(inHouseCardsOf(VIEW, 'kiosque')).toEqual([]);
    expect(inHouseCardsOf(VIEW, '')[0]?.pointable.map((line) => line.orderId)).toEqual(['ord_1']);
  });

  it('dit « Tout est pointé » quand rien ne reste', () => {
    const [card] = inHouseCardsOf(
      { month: '2026-11', restaurants: [{ ...VIEW.restaurants[0]!, toPoint: 0 }] },
      '',
    );
    expect(card?.subtitle).toBe('Tout est pointé');
  });
});

describe('monthTitle', () => {
  it('écrit le mois en toutes lettres', () => {
    expect(monthTitle('2026-03')).toBe('mars 2026');
  });
});
