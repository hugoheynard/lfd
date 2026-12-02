import { NO_ERRORS_SCHEMA } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import {
  AccountingAdjustmentsService,
  type AdjustmentProposalsRequest,
} from '../../accounting-adjustments.service';
import { LegalEntitiesService } from '../../legal-entities.service';
import { FlowRateCurve } from '../flow-rate-curve/flow-rate-curve';
import { dayOfParam, RattrapagesPage, tabOfParam } from './rattrapages-page';

/**
 * La page porte son titre et ouvre sur l'onglet « Par jour » : le jour de
 * l'adresse et son calendrier ; « À constater » lit sa liste quand on l'ouvre, et « Par l'arrêt
 * de sa tournée » ouvre « Arrêts ouverts », qui lit la sienne — et seulement
 * alors. « À valider » vient après « Clôtures », suivi de « Mes
 * propositions » ; son compteur n'est lu que pour qui peut valider, et
 * l'onglet le tient à jour à chaque lecture.
 */
describe('RattrapagesPage', () => {
  interface Reads {
    count: number;
    unconfirmed: number;
    days?: string[];
    months?: string[];
  }

  function configure(
    openStopsReads: Reads,
    permissions: readonly StaffPermission[] = ['b2b_accounting_adjustments:read'],
    proposalReads: AdjustmentProposalsRequest[] = [],
  ): void {
    TestBed.configureTestingModule({
      imports: [RattrapagesPage],
      providers: [
        provideRouter([]),
        {
          provide: AccountingAdjustmentsService,
          useValue: {
            closures: () =>
              Promise.resolve({
                entityId: 'le_1',
                hold: { holds: true, enabledFrom: '2026-11-29T10:00:00.000Z' },
                closures: [],
                truncated: false,
              }),
            pointageDay: (_entityId: string, day: string) => {
              openStopsReads.days?.push(day);
              return Promise.resolve({
                entityId: 'le_1',
                day,
                hold: { holds: true, enabledFrom: '2026-11-29T10:00:00.000Z' },
                closures: [],
                truncated: false,
              });
            },
            pointageMonth: (_entityId: string, month: string) => {
              openStopsReads.months?.push(month);
              return Promise.resolve({
                entityId: 'le_1',
                month,
                days: [
                  { day: '2026-11-03', orderCount: 2, pointedCount: 2, status: 'pointed' },
                  { day: '2026-11-04', orderCount: 1, pointedCount: 0, status: 'to_point' },
                ],
                truncated: false,
              });
            },
            unconfirmedDeliveries: () => {
              openStopsReads.unconfirmed += 1;
              return Promise.resolve({
                before: '2026-11-29',
                orders: [
                  {
                    orderId: 'ord_1',
                    orderNumber: 'CMD-2026-0042',
                    companyId: 'co_1',
                    companyName: 'Café des Arts',
                    companyTradeName: '',
                    serviceDay: '2026-11-27',
                    fulfillmentMethod: 'delivery',
                    everOnRound: true,
                    proposalPendingSince: null,
                    totalHtCents: 4_250,
                    awaitingRemainder: false,
                    remainderPlannedOn: null,
                  },
                ],
              });
            },
            // Le taux, dans l'onglet « Statistiques » : sa lecture échoue ici,
            // la carte le dit.
            flowRate: () => Promise.reject(new Error('hors sujet')),
            proposals: (request: AdjustmentProposalsRequest) => {
              proposalReads.push(request);
              return Promise.resolve({
                proposals: [],
                total: request.status === 'pending' ? 2 : 1,
                page: 1,
                pageSize: request.pageSize,
              });
            },
            openStops: () => {
              openStopsReads.count += 1;
              return Promise.resolve({
                before: '2026-11-29',
                stops: [],
                total: 0,
                page: 1,
                pageSize: 50,
              });
            },
          },
        },
        {
          provide: LegalEntitiesService,
          useValue: {
            list: () => Promise.resolve([{ id: 'le_1', name: 'La Folie Douce', archivedAt: null }]),
          },
        },
        {
          provide: PermissionsStore,
          useValue: {
            can: (p: StaffPermission) => permissions.includes(p),
            identity: () => null,
          },
        },
        { provide: NotifyService, useValue: { success: () => undefined } },
        { provide: FoldPanelHostService, useValue: { open: () => undefined } },
      ],
    });
    // ECharts peint sur un canevas que jsdom n'a pas.
    TestBed.overrideComponent(FlowRateCurve, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
  }

  async function openTab(fixture: ComponentFixture<RattrapagesPage>, label: string): Promise<void> {
    const page = fixture.nativeElement as HTMLElement;
    const tab = [...page.querySelectorAll<HTMLElement>('[role="tab"]')].find(
      (element) => element.textContent?.trim() === label,
    );
    tab?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('ouvre sur « Par jour » : le jour de l’adresse, et le calendrier de son mois en vert et rouge', async () => {
    const reads = { count: 0, unconfirmed: 0, days: [] as string[], months: [] as string[] };
    configure(reads);
    const fixture = TestBed.createComponent(RattrapagesPage);
    fixture.componentRef.setInput('jour', '2026-11-03');
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.textContent).toContain('Pointage et réconciliation');
    expect(reads.days).toEqual(['2026-11-03']);
    expect(reads.months).toEqual(['2026-11']);
    expect(page.querySelector('[data-day-title]')?.textContent).toContain('Mardi 3 novembre 2026');
    expect(page.querySelector('[data-day="2026-11-03"]')?.getAttribute('data-day-tone')).toBe(
      'pointed',
    );
    expect(page.querySelector('[data-day="2026-11-04"]')?.getAttribute('data-day-tone')).toBe(
      'to-point',
    );
    expect(page.querySelector('[data-day="2026-11-05"]')?.getAttribute('data-day-tone')).toBe(
      'none',
    );
    expect(page.textContent).toContain('Aucun bon à pointer ce jour');
    expect(reads.unconfirmed).toBe(0);
  });

  it('« À constater » lit sa liste quand on l’ouvre, sans lire les autres ni le taux', async () => {
    const reads = { count: 0, unconfirmed: 0 };
    configure(reads);
    const fixture = TestBed.createComponent(RattrapagesPage);
    fixture.componentRef.setInput('onglet', 'a-constater');
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(reads.unconfirmed).toBe(1);
    expect(page.textContent).toContain('CMD-2026-0042');
    expect(page.querySelector('app-closures-tab')).toBeNull();
    expect(page.querySelector('app-flow-rate-card')).toBeNull();
    expect(reads.count).toBe(0);
  });

  it('« Clôtures » s’ouvre au clic', async () => {
    const reads = { count: 0, unconfirmed: 0 };
    configure(reads);
    const fixture = TestBed.createComponent(RattrapagesPage);
    await fixture.whenStable();
    fixture.detectChanges();

    await openTab(fixture, 'Clôtures');
    const page = fixture.nativeElement as HTMLElement;

    expect(page.querySelector('app-closures-tab')).not.toBeNull();
    expect(page.textContent).toContain('Aucune clôture à venir');
  });

  it('le taux vit dans l’onglet « Statistiques », et ?onglet=statistiques y ouvre', async () => {
    configure({ count: 0, unconfirmed: 0 });
    const fixture = TestBed.createComponent(RattrapagesPage);
    fixture.componentRef.setInput('onglet', 'statistiques');
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.querySelector('app-flow-rate-card')).not.toBeNull();
    expect(page.querySelector('app-unconfirmed-deliveries-tab')).toBeNull();
  });

  it('« Par l’arrêt de sa tournée » ouvre l’onglet « Arrêts ouverts »', async () => {
    const reads = { count: 0, unconfirmed: 0 };
    configure(reads);
    const fixture = TestBed.createComponent(RattrapagesPage);
    fixture.componentRef.setInput('onglet', 'a-constater');
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    page.querySelector<HTMLButtonElement>('[data-delivery-by-stop] button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(reads.count).toBe(1);
    expect(page.textContent).toContain('Aucun arrêt ouvert');
    expect(page.querySelector('app-unconfirmed-deliveries-tab')).toBeNull();
  });

  it('« Par jour » d’abord, « Statistiques » en dernier, sans compteur lu sans le droit', async () => {
    const proposalReads: AdjustmentProposalsRequest[] = [];
    configure({ count: 0, unconfirmed: 0 }, ['b2b_accounting_adjustments:read'], proposalReads);
    const fixture = TestBed.createComponent(RattrapagesPage);
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    const labels = [...page.querySelectorAll<HTMLElement>('[role="tab"]')].map((tab) =>
      tab.textContent?.trim(),
    );
    expect(labels).toEqual([
      'Par jour',
      'À constater',
      'Clôtures',
      'À valider',
      'Mes propositions',
      'Arrêts ouverts',
      'Statistiques',
    ]);
    expect(proposalReads).toEqual([]);
  });

  it('pour qui peut valider, « À valider » porte le nombre de propositions qui attendent', async () => {
    const proposalReads: AdjustmentProposalsRequest[] = [];
    configure(
      { count: 0, unconfirmed: 0 },
      ['b2b_accounting_adjustments:read', 'b2b_accounting_adjustments_approval:write'],
      proposalReads,
    );
    const fixture = TestBed.createComponent(RattrapagesPage);
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    const tab = [...page.querySelectorAll<HTMLElement>('[role="tab"]')].find((element) =>
      element.textContent?.includes('À valider'),
    );
    expect(tab?.textContent).toContain('3');
    expect(proposalReads.map((read) => [read.status, read.pageSize])).toEqual([
      ['executing', 1],
      ['pending', 1],
    ]);
  });

  it('« Mes propositions » lit les propositions de l’appelant quand on l’ouvre', async () => {
    const proposalReads: AdjustmentProposalsRequest[] = [];
    configure({ count: 0, unconfirmed: 0 }, ['b2b_accounting_adjustments:read'], proposalReads);
    const fixture = TestBed.createComponent(RattrapagesPage);
    await fixture.whenStable();
    fixture.detectChanges();

    await openTab(fixture, 'Mes propositions');

    expect(proposalReads.map((read) => read.mine)).toEqual([true]);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Aucune proposition');
  });
});

describe("l'onglet des rattrapages dans l'adresse", () => {
  it('chaque mot nomme son onglet ; inconnu ou absent, « Par jour »', () => {
    expect(tabOfParam('par-jour')).toBe('by-day');
    expect(tabOfParam('clotures')).toBe('closures');
    expect(tabOfParam('a-valider')).toBe('to-approve');
    expect(tabOfParam('mes-propositions')).toBe('mine');
    expect(tabOfParam('arrets-ouverts')).toBe('open-stops');
    expect(tabOfParam('statistiques')).toBe('statistics');
    expect(tabOfParam('a-constater')).toBe('to-confirm');
    expect(tabOfParam('inconnu')).toBe('by-day');
    expect(tabOfParam(undefined)).toBe('by-day');
  });

  it('le jour de l’adresse, ou aujourd’hui s’il manque ou se lit mal', () => {
    expect(dayOfParam('2026-11-03')).toBe('2026-11-03');
    expect(dayOfParam(undefined)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(dayOfParam('demain')).toBe(dayOfParam(undefined));
  });
});
