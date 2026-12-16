import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PointageClosureView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { BillingRhythmsService } from '../../../comptabilite/billing-rhythms.service';
import { LegalEntitiesService } from '../../../comptabilite/legal-entities.service';
import { MonthlyInvoicesService } from '../../../comptabilite/monthly-invoices.service';
import { NotifyService } from '../../../notify.service';
import { cycleOf, groupOf, orderOf, VALIDATED } from '../closing-cycles.testing';
import { ToCloseView } from './to-close-view';

const ALL: readonly StaffPermission[] = [
  'b2b_accounting_adjustments:write',
  'b2b_accounting:write',
];

interface Scene {
  closures: readonly PointageClosureView[];
  readonly permissions?: readonly StaffPermission[];
}

async function render(scene: Scene) {
  const points: { closesAt: string; companyId: string; orderIds: readonly string[] }[] = [];
  const issued: unknown[] = [];
  let reads = 0;
  TestBed.configureTestingModule({
    imports: [ToCloseView],
    providers: [
      provideRouter([]),
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          closures: () => {
            reads += 1;
            return Promise.resolve({
              entityId: 'le1',
              hold: { holds: true, enabledFrom: '2026-11-01T00:00:00.000Z' },
              closures: scene.closures,
              truncated: false,
            });
          },
          pointOrders: (closesAt: string, companyId: string, payload: { orderIds: string[] }) => {
            points.push({ closesAt, companyId, orderIds: payload.orderIds });
            return Promise.resolve();
          },
        },
      },
      {
        provide: LegalEntitiesService,
        useValue: {
          list: () => Promise.resolve([{ id: 'le1', name: 'La Folie', archivedAt: null }]),
        },
      },
      {
        provide: BillingRhythmsService,
        useValue: {
          calendar: (legalEntityId: string, month: string) =>
            Promise.resolve({
              legalEntityId,
              month,
              rhythms: [
                {
                  periods: [
                    {
                      closesAt: cycleOf().closesAt,
                      collectionDay: '2026-12-04',
                      procedureId: 'le1~2026-12-01',
                    },
                  ],
                },
              ],
            }),
        },
      },
      {
        provide: MonthlyInvoicesService,
        useValue: {
          issue: (payload: unknown) => {
            issued.push(payload);
            return Promise.resolve({
              issued: [{ payerCompanyId: 'co_1', number: 'FA-1', issuedOn: '2026-12-02' }],
              blocked: [],
            });
          },
        },
      },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
      {
        provide: PermissionsStore,
        useValue: {
          can: (permission: StaffPermission) => (scene.permissions ?? ALL).includes(permission),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ToCloseView);
  await settle(fixture);
  return { fixture, points, issued, reads: () => reads };
}

async function settle(fixture: ComponentFixture<ToCloseView>): Promise<void> {
  for (let tick = 0; tick < 4; tick += 1) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
}

const host = (fixture: ComponentFixture<ToCloseView>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

describe('Commandes › À pointer', () => {
  it('ouvre sur les factures du prochain cycle : le jour du prélèvement, le total, le reste', async () => {
    const { fixture } = await render({ closures: [cycleOf()] });
    const card = host(fixture).querySelector('[data-close-cycle]');

    expect(card?.textContent).toContain('Prélèvement du 4 déc. 2026');
    expect(card?.textContent).toMatch(/10,00/);
    expect(card?.querySelector('[data-close-procedure]')?.getAttribute('href')).toBe(
      '/comptabilite/procedure-de-prelevement/le1~2026-12-01',
    );
    expect(host(fixture).querySelector('[data-invoice-total]')?.textContent).toMatch(/10,00/);
  });

  it('valide les seuls bons sans écart d’une facture, puis relit', async () => {
    const { fixture, points, reads } = await render({
      closures: [
        cycleOf({
          groups: [
            groupOf({
              orders: [
                orderOf('b'),
                orderOf('a'),
                orderOf('c', { gaps: ['unsettled'] }),
                orderOf('d', VALIDATED),
              ],
            }),
          ],
        }),
      ],
    });
    const button = host(fixture).querySelector<HTMLButtonElement>('[data-validate-invoice]');
    expect(button?.textContent).toContain('Valider les 2 bons');
    button?.click();
    await settle(fixture);

    expect(points).toEqual([
      { closesAt: cycleOf().closesAt, companyId: 'co_1', orderIds: ['a', 'b'] },
    ]);
    expect(reads()).toBe(2);
  });

  it('sans le droit d’écrire, aucun geste', async () => {
    const { fixture } = await render({ closures: [cycleOf()], permissions: [] });
    expect(host(fixture).querySelector('[data-validate-invoice]')).toBeNull();
    expect(host(fixture).querySelector('[data-invoice-total]')).not.toBeNull();
  });

  it('une facture retenue, tout validé, s’émet d’ici', async () => {
    const { fixture, issued } = await render({
      closures: [
        cycleOf({
          passed: true,
          groups: [groupOf({ toPointCount: 0, orders: [orderOf('a', VALIDATED)] })],
        }),
      ],
    });
    host(fixture).querySelector<HTMLButtonElement>('[data-issue-invoice]')?.click();
    await settle(fixture);

    expect(issued).toEqual([{ legalEntityId: 'le1', periodClosesAt: cycleOf().closesAt }]);
  });
});
