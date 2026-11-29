import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { FlowRateCurve } from '../flow-rate-curve/flow-rate-curve';
import { RattrapagesPage } from './rattrapages-page';

/**
 * La page porte son titre et ouvre sur l'onglet « À constater », qui lit sa
 * liste ; « Par l'arrêt de sa tournée » ouvre « Arrêts ouverts », qui lit la
 * sienne — et seulement alors.
 */
describe('RattrapagesPage', () => {
  function configure(openStopsReads: { count: number }): void {
    TestBed.configureTestingModule({
      imports: [RattrapagesPage],
      providers: [
        provideRouter([]),
        {
          provide: AccountingAdjustmentsService,
          useValue: {
            unconfirmedDeliveries: () =>
              Promise.resolve({
                before: '2026-11-29',
                orders: [
                  {
                    orderId: 'ord_1',
                    orderNumber: 'CMD-2026-0042',
                    companyId: 'co_1',
                    companyName: 'Café des Arts',
                    serviceDay: '2026-11-27',
                    fulfillmentMethod: 'delivery',
                    totalCents: 4_250,
                    awaitingRemainder: false,
                    remainderPlannedOn: null,
                  },
                ],
              }),
            // Le taux en tête de page : sa lecture échoue ici, la carte le dit
            // et les onglets restent à l'écran.
            flowRate: () => Promise.reject(new Error('hors sujet')),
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
          provide: PermissionsStore,
          useValue: {
            can: (p: StaffPermission) => p === 'b2b_accounting_adjustments:read',
          },
        },
        { provide: NotifyService, useValue: { success: () => undefined } },
        { provide: FoldPanelHostService, useValue: { open: () => undefined } },
      ],
    });
    // ECharts peint sur un canevas que jsdom n'a pas.
    TestBed.overrideComponent(FlowRateCurve, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
  }

  it('ouvre sur l’onglet « À constater », sans lire les arrêts ouverts', async () => {
    const reads = { count: 0 };
    configure(reads);
    const fixture = TestBed.createComponent(RattrapagesPage);
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.textContent).toContain('Rattrapages');
    expect(page.textContent).toContain('À constater');
    expect(page.textContent).toContain('Arrêts ouverts');
    expect(page.textContent).toContain('CMD-2026-0042');
    expect(reads.count).toBe(0);
  });

  it('« Par l’arrêt de sa tournée » ouvre l’onglet « Arrêts ouverts »', async () => {
    const reads = { count: 0 };
    configure(reads);
    const fixture = TestBed.createComponent(RattrapagesPage);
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
});
