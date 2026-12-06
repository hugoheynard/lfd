import { NO_ERRORS_SCHEMA } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import {
  AccountingAdjustmentsService,
  type AdjustmentProposalsRequest,
} from '../../accounting-adjustments.service';
import { LegalEntitiesService } from '../../legal-entities.service';
import { FlowRateCurve } from '../../../commandes/rattrapages/flow-rate-curve/flow-rate-curve';
import { RattrapagesPage, tabOfRoute } from './rattrapages-page';

/**
 * La page du pointage s'ouvre sur « Pointage », par date (le jour et son mini
 * calendrier), ou par clôture avec `?vue=cloture` ; « Restaurants » suit. Rien
 * de ce qui est parti dans Commandes ne s'y lit.
 */
describe('RattrapagesPage', () => {
  interface Reads {
    count: number;
    unconfirmed: number;
  }

  function configure(
    openStopsReads: Reads,
    permissions: readonly StaffPermission[] = ['b2b_accounting_adjustments:read'],
    proposalReads: AdjustmentProposalsRequest[] = [],
  ): void {
    TestBed.configureTestingModule({
      imports: [RattrapagesPage],
      providers: [
        // Les onglets ont leur chemin : le routeur de test les connaît.
        provideRouter([
          { path: 'comptabilite/pointage', children: [] },
          { path: 'comptabilite/pointage/restaurants', children: [] },
        ]),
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
            pointageDay: (_entityId: string, day: string) =>
              Promise.resolve({
                entityId: 'le_1',
                day,
                hold: { holds: true, enabledFrom: '2026-11-29T10:00:00.000Z' },
                closures: [],
                truncated: false,
              }),
            pointageMonth: (_entityId: string, month: string) =>
              Promise.resolve({ entityId: 'le_1', month, days: [], truncated: false }),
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

  it('ouvre sur « Pointage », par date, sans lire « À constater » ni le taux', async () => {
    const reads = { count: 0, unconfirmed: 0 };
    configure(reads);
    const fixture = TestBed.createComponent(RattrapagesPage);
    fixture.componentRef.setInput('jour', '2026-11-03');
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.querySelector('h1')?.textContent).toContain('Pointage');
    expect(page.querySelector('app-closures-tab')).not.toBeNull();
    expect(page.querySelector('[data-day-title]')?.textContent).toContain('Mardi 3 novembre 2026');
    expect(page.querySelector('app-pointage-calendar')).not.toBeNull();
    expect(page.querySelector('app-flow-rate-card')).toBeNull();
    expect(reads.count).toBe(0);
  });

  it('?vue=cloture ouvre le pointage par clôture, sans calendrier', async () => {
    configure({ count: 0, unconfirmed: 0 });
    const fixture = TestBed.createComponent(RattrapagesPage);
    fixture.componentRef.setInput('vue', 'cloture');
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.querySelector('app-pointage-calendar')).toBeNull();
    expect(page.textContent).toContain('Aucune clôture à venir');
  });

  it('deux onglets seulement : « Pointage » et « Restaurants »', async () => {
    configure({ count: 0, unconfirmed: 0 });
    const fixture = TestBed.createComponent(RattrapagesPage);
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const labels = [...page.querySelectorAll<HTMLElement>('[role="tab"]')].map(
      (tab) => tab.textContent?.trim() ?? '',
    );

    expect(labels).toEqual(['Pointage', 'Restaurants']);
    await openTab(fixture, 'Restaurants');
    expect(page.querySelector('app-in-house-tab')).not.toBeNull();
  });
});

describe("l'onglet du pointage dans le chemin", () => {
  it('la route donne l’onglet ; absent ou inconnu, « Pointage »', () => {
    expect(tabOfRoute('restaurants')).toBe('restaurants');
    expect(tabOfRoute('closures')).toBe('closures');
    expect(tabOfRoute(undefined)).toBe('closures');
  });
});
