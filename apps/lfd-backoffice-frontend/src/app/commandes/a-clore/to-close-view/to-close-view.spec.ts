import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  MonthlyInvoiceReportView,
  PointageClosureView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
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
  /** Les refus de l'émission, à côté de la facture habituelle émise. */
  readonly blocked?: MonthlyInvoiceReportView['blocked'];
}

async function render(scene: Scene) {
  const points: { closesAt: string; companyId: string; orderIds: readonly string[] }[] = [];
  const issued: unknown[] = [];
  const said: string[] = [];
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
              blocked: scene.blocked ?? [],
            });
          },
        },
      },
      {
        provide: NotifyService,
        useValue: {
          success: (text: string) => said.push(`émise : ${text}`),
          refused: (_error: unknown, text: string) => said.push(`refusée : ${text}`),
          error: () => undefined,
        },
      },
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
  return { fixture, points, issued, said, reads: () => reads };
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

  it('pointe les seuls bons sans écart d’une facture, puis relit', async () => {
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
    expect(button?.textContent).toContain('Pointer les 2 bons');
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

  it('une facture retenue, tout pointé, s’émet d’ici', async () => {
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

  it('une commande facturée à part a sa ligne, qui nomme la commande', async () => {
    const { fixture } = await render({
      closures: [
        cycleOf({
          groups: [
            groupOf(),
            groupOf({
              orders: [orderOf('o9')],
              separateOrder: { orderId: 'o9', orderNumber: 'CMD-9' },
            }),
          ],
        }),
      ],
    });

    expect(host(fixture).querySelectorAll('[data-invoice-total]')).toHaveLength(2);
    const mentions = [...host(fixture).querySelectorAll('[data-invoice-separate]')];
    expect(mentions.map((node) => node.textContent)).toEqual(['À part : CMD-9']);
  });

  it('« Émettre » dit l’issue de SA facture, pas celle de l’autre du même client', async () => {
    const separateOrder = { orderId: 'o9', orderNumber: 'CMD-9' };
    const ready = { toPointCount: 0, orders: [orderOf('a', VALIDATED)] };
    const { fixture, said } = await render({
      closures: [
        cycleOf({ passed: true, groups: [groupOf(ready), groupOf({ ...ready, separateOrder })] }),
      ],
      blocked: [{ payerCompanyId: 'co_1', message: 'SIREN manquant.', separateOrder }],
    });
    for (const rank of [0, 1]) {
      host(fixture).querySelectorAll<HTMLButtonElement>('[data-issue-invoice]')[rank]?.click();
      await settle(fixture);
      // Le bouton suivant ne se rouvre qu'une fois le cycle relu.
      await settle(fixture);
    }

    expect(said).toEqual(['émise : Facture FA-1 émise.', 'refusée : SIREN manquant.']);
  });
});
