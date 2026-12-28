import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { addDays } from '@lfd/contracts';
import type {
  MonthlyInvoiceReportView,
  PointageClosureView,
  StaffPermission,
  UnconfirmedDeliveryView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { BillingRhythmsService } from '../../../comptabilite/billing-rhythms.service';
import { LegalEntitiesService } from '../../../comptabilite/legal-entities.service';
import { MonthlyInvoicesService } from '../../../comptabilite/monthly-invoices.service';
import { NotifyService } from '../../../notify.service';
import { parisToday } from '../../../shared/paris-today';
import { cycleOf, groupOf, orderOf, VALIDATED } from '../closing-cycles.testing';
import { ToCloseView } from './to-close-view';

const ALL: readonly StaffPermission[] = [
  'b2b_accounting_adjustments:write',
  'b2b_accounting:write',
];

interface Scene {
  closures: readonly PointageClosureView[];
  readonly unconfirmed?: readonly UnconfirmedDeliveryView[] | 'illisible';
  /** Le client dont le serveur refuse le lot. */
  readonly refusedPayer?: string;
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
          unconfirmedDeliveries: () =>
            scene.unconfirmed === 'illisible'
              ? Promise.reject(new Error('panne'))
              : Promise.resolve({ before: '', orders: scene.unconfirmed ?? [] }),
          pointOrders: (closesAt: string, companyId: string, payload: { orderIds: string[] }) => {
            if (companyId === scene.refusedPayer) return Promise.reject(new Error('écart'));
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

const missingOf = (
  id: string,
  over: Partial<UnconfirmedDeliveryView> = {},
): UnconfirmedDeliveryView => ({
  orderId: id,
  orderNumber: `ORD-${id}`,
  companyId: 'co_9',
  companyName: 'SARL Le Refuge',
  companyTradeName: 'Le Refuge',
  serviceDay: parisToday(),
  fulfillmentMethod: 'pickup',
  everOnRound: false,
  proposalPendingSince: null,
  totalHtCents: 2_000,
  awaitingRemainder: false,
  remainderPlannedOn: null,
  ...over,
});

describe('Commandes › À pointer', () => {
  it('signale les bons pas constatés, les retards d’abord, et mène à « À constater »', async () => {
    const { fixture } = await render({
      closures: [cycleOf()],
      unconfirmed: [
        missingOf('jour'),
        missingOf('retard', { serviceDay: addDays(parisToday(), -2) }),
      ],
    });
    const table = host(fixture).querySelector('[data-missing-handovers]');
    expect(table?.textContent).toContain('1 bon en retard, 1 bon prévu aujourd’hui');
    const links = [...(table?.querySelectorAll('[data-go-confirm]') ?? [])];
    expect(links.map((link) => link.getAttribute('data-go-confirm'))).toEqual(['retard', 'jour']);
    expect(links[0]?.getAttribute('href')).toBe('/commandes/a-constater?q=Le%20Refuge');
  });

  it('ne signale ni un particulier, ni un bon qu’une facture montre déjà', async () => {
    const { fixture } = await render({
      closures: [cycleOf()],
      unconfirmed: [missingOf('p', { companyId: null }), missingOf('o1')],
    });
    expect(host(fixture).querySelector('[data-missing-handovers]')).toBeNull();
  });

  it('dit que les manques sont illisibles, sans cacher les factures', async () => {
    const { fixture } = await render({ closures: [cycleOf()], unconfirmed: 'illisible' });
    expect(host(fixture).querySelector('[data-missing-error]')).not.toBeNull();
    expect(host(fixture).querySelector('[data-invoice-total]')).not.toBeNull();
  });

  it('pointe tout le cycle, un lot par facture ; un refus est nommé et n’arrête pas la suite', async () => {
    const { fixture, points, reads } = await render({
      refusedPayer: 'co_2',
      closures: [
        cycleOf({
          groups: [
            groupOf({ payerCompanyId: 'co_2', payerName: 'Bar Refusé', orders: [orderOf('x')] }),
            groupOf({ orders: [orderOf('a'), orderOf('c', { gaps: ['unsettled'] })] }),
            groupOf({ payerCompanyId: 'co_3', orders: [orderOf('b'), orderOf('d', VALIDATED)] }),
          ],
        }),
      ],
    });
    const button = host(fixture).querySelector<HTMLButtonElement>('[data-validate-all]');
    expect(button?.textContent).toContain('Pointer les 3 bons sans écart');
    button?.click();
    await settle(fixture);
    await settle(fixture);

    expect(
      points.map(({ companyId, orderIds }) => `${companyId}:${orderIds.join(',')}`).sort(),
    ).toEqual(['co_1:a', 'co_3:b']);
    expect(host(fixture).querySelector('[data-validate-all-refusals]')?.textContent).toContain(
      'Bar Refusé',
    );
    expect(reads()).toBe(2);
  });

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
    expect(host(fixture).querySelector('[data-validate-all]')).toBeNull();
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

  /** Régression : tout pointé, une clôture passée jamais émise sortait de la page, « Émettre » avec elle. */
  it('une facture passée que rien ne retient plus, jamais émise, reste et s’émet', async () => {
    const { fixture } = await render({
      closures: [
        cycleOf({
          passed: true,
          retainedCount: 0,
          groups: [
            groupOf({ verdict: 'will_leave', toPointCount: 0, orders: [orderOf('a', VALIDATED)] }),
          ],
        }),
      ],
    });
    expect(host(fixture).querySelector('[data-issue-invoice]')).not.toBeNull();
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
