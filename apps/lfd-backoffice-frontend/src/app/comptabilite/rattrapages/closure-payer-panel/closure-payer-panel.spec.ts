import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  MonthlyInvoiceReportView,
  PointageClosurePayerGroupView,
  PointageClosurePayerView,
  PointageOrderView,
  PointOrdersPayload,
  StaffPermission,
} from '@lfd/contracts';
import { FoldPanelHostService, FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { euros } from '../../invoice-dossier-format';
import { MonthlyInvoicesService } from '../../monthly-invoices.service';
import { DeliveredCorrectionDialog } from '../delivered-correction-dialog/delivered-correction-dialog';
import { ObservedCancellationDialog } from '../observed-cancellation-dialog/observed-cancellation-dialog';
import { ClosurePayerPanel, type ClosurePayerPanelData } from './closure-payer-panel';

/** Un montant tel que l'écran l'écrit (l'espace avant « € » est insécable). */
const E = euros(4_250);
/**
 * Ce que ces cas tiennent : un bon dit ses écarts en mots et son pointage
 * (qui, quand, note) ; un bon qui a un écart ne se sélectionne pas ;
 * « Pointer » envoie la sélection et la note sous une clé d'intention, et un
 * refus du serveur s'affiche tel quel, la sélection gardée ; « Dépointer »
 * remet un bon à pointer ; « Émettre » ne s'offre que sur une facture passée
 * retenue entièrement pointée, et seulement avec le droit de la Comptabilité ;
 * sans le droit d'écrire, aucun geste. « Constater l'annulation » s'offre sur
 * un bon pas pointé qu'aucune proposition n'attend, ouvre son dialogue
 * par-dessus le panneau avec les autres bons du client, et une proposition
 * faite se dit puis relit ; l'écart et le bloqueur d'une proposition qui
 * attend se disent en mots. Sur un bon remis s'offrent aussi « Corriger le
 * livré », « Un article en plus » et « Un article remplacé ».
 *
 * Des jours seulement affichés : aucun n'est comparé à l'horloge.
 */

const DATA: ClosurePayerPanelData = {
  entityId: 'le_1',
  closesAt: '2026-11-30T23:00:00.000Z',
  payerCompanyId: 'co_1',
  payerName: 'Café des Arts',
};

const order = (over: Partial<PointageOrderView> = {}): PointageOrderView => ({
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  companyId: 'co_1',
  receivedOn: '2026-11-12',
  settledOn: '2026-11-12',
  totalCents: 4_250,
  gaps: [],
  heldForPointage: true,
  pointage: null,
  ...over,
});

const group = (
  over: Partial<PointageClosurePayerGroupView> = {},
): PointageClosurePayerGroupView => ({
  payerCompanyId: 'co_1',
  payerName: 'Café des Arts',
  mandateReference: null,
  budgetCommitmentNumber: null,
  periodStartsAt: '2026-10-31T23:00:00.000Z',
  orderCount: 3,
  toPointCount: 1,
  verdict: 'retained',
  orderBlockers: ['order_not_pointed'],
  payerBlockers: [],
  periodQuote: false,
  retainedUntil: '2026-12-31T22:55:00.000Z',
  resumedOn: null,
  retainedMessage: null,
  orders: [
    order(),
    order({ orderId: 'ord_2', orderNumber: 'CMD-2026-0043', gaps: ['unsettled', 'open_stop'] }),
    order({
      orderId: 'ord_3',
      orderNumber: 'CMD-2026-0044',
      heldForPointage: false,
      pointage: {
        pointedAt: '2026-11-28T08:30:00.000Z',
        pointedByStaffId: 'st_me',
        note: 'BL relu',
      },
    }),
  ],
  ...over,
});

const viewOf = (
  groups: readonly PointageClosurePayerGroupView[],
  passed = false,
): PointageClosurePayerView => ({
  entityId: 'le_1',
  closesAt: DATA.closesAt,
  issuesAt: '2026-11-30T22:55:00.000Z',
  passed,
  payerCompanyId: 'co_1',
  hold: { holds: true, enabledFrom: '2026-11-01T10:00:00.000Z' },
  groups,
});

const WRITER: readonly StaffPermission[] = [
  'b2b_accounting_adjustments:read',
  'b2b_accounting_adjustments:write',
];

interface Setup {
  readonly views: readonly PointageClosurePayerView[];
  readonly permissions: readonly StaffPermission[];
  readonly refusePoint?: string;
  readonly report?: MonthlyInvoiceReportView;
  readonly proposed?: boolean;
}

async function render(setup: Setup) {
  const pointed: { payload: PointOrdersPayload; key: string }[] = [];
  const retracted: { orderId: string; key: string }[] = [];
  const issued: unknown[] = [];
  const toasts: string[] = [];
  const closed: unknown[] = [];
  const opened: { component: unknown; options: { stack?: boolean; data: unknown } }[] = [];
  let reads = 0;
  TestBed.configureTestingModule({
    imports: [ClosurePayerPanel],
    providers: [
      provideRouter([]),
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          closurePayer: () => {
            const view = setup.views[Math.min(reads, setup.views.length - 1)];
            reads += 1;
            return Promise.resolve(view);
          },
          pointOrders: (_c: string, _p: string, payload: PointOrdersPayload, key: string) => {
            pointed.push({ payload, key });
            return setup.refusePoint === undefined
              ? Promise.resolve()
              : Promise.reject(
                  new HttpErrorResponse({
                    status: 409,
                    error: { code: 'accounting.pointage.refused', message: setup.refusePoint },
                  }),
                );
          },
          retractPointage: (orderId: string, key: string) => {
            retracted.push({ orderId, key });
            return Promise.resolve();
          },
        },
      },
      {
        provide: MonthlyInvoicesService,
        useValue: {
          issue: (payload: unknown) => {
            issued.push(payload);
            return Promise.resolve(setup.report);
          },
        },
      },
      {
        provide: PermissionsStore,
        useValue: {
          can: (p: StaffPermission) => setup.permissions.includes(p),
          identity: () => ({ id: 'st_me' }),
        },
      },
      {
        provide: NotifyService,
        useValue: { success: (message: string) => toasts.push(message), error: () => undefined },
      },
      { provide: FoldPanelRef, useValue: { close: (value?: unknown) => closed.push(value) } },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (component: unknown, options: { stack?: boolean; data: unknown }) => {
            opened.push({ component, options });
            return { closed: Promise.resolve(setup.proposed) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ClosurePayerPanel);
  fixture.componentRef.setInput('data', DATA);
  await fixture.whenStable();
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const click = async (selector: string): Promise<void> => {
    page.querySelector<HTMLElement>(selector)?.click();
    await settle();
  };
  return {
    fixture,
    page,
    pointed,
    retracted,
    issued,
    toasts,
    closed,
    opened,
    click,
    settle,
    reads: () => reads,
  };
}

/** Coche un bon par sa case fold. */
async function check(
  page: HTMLElement,
  orderId: string,
  settle: () => Promise<void>,
): Promise<void> {
  page.querySelector<HTMLInputElement>(`[data-select-order="${orderId}"] input`)?.click();
  await settle();
}

describe('ClosurePayerPanel', () => {
  it('dit les écarts en mots, et le pointage vivant : qui, quand, note', async () => {
    const { page } = await render({ views: [viewOf([group()])], permissions: WRITER });

    const gaps = page.querySelector('[data-order-gaps="ord_2"]')?.textContent ?? '';
    expect(gaps).toContain('Retiré, mais pas encore soldé');
    expect(gaps).toContain('Un arrêt de tournée est resté ouvert');
    const mark = page.querySelector('[data-order-pointed="ord_3"]')?.textContent ?? '';
    expect(mark).toContain('Pointé le 28 novembre 2026 à 9h30, par vous');
    expect(mark).toContain('« BL relu »');
    expect(page.querySelector('[data-order-to-point="ord_1"]')).not.toBeNull();
  });

  it('un bon qui a un écart, ou déjà pointé, ne se sélectionne pas', async () => {
    const { page } = await render({ views: [viewOf([group()])], permissions: WRITER });

    expect(page.querySelector('[data-select-order="ord_1"]')).not.toBeNull();
    expect(page.querySelector('[data-select-order="ord_2"]')).toBeNull();
    expect(page.querySelector('[data-select-order="ord_3"]')).toBeNull();
    expect(page.querySelector('[data-select-all]')?.textContent).toContain('les 1 bons pointables');
  });

  it('« Pointer » envoie la sélection et la note sous une clé d’intention, puis relit', async () => {
    const pointedView = viewOf([
      group({
        toPointCount: 0,
        orders: [
          order({
            heldForPointage: false,
            pointage: {
              pointedAt: '2026-11-29T09:00:00.000Z',
              pointedByStaffId: 'st_me',
              note: 'ok',
            },
          }),
        ],
      }),
    ]);
    const { fixture, page, pointed, toasts, settle, reads } = await render({
      views: [viewOf([group()]), pointedView],
      permissions: WRITER,
    });

    expect(page.querySelector<HTMLButtonElement>('[data-point-selection]')?.disabled).toBe(true);
    await check(page, 'ord_1', settle);
    const note = page.querySelector<HTMLTextAreaElement>('[data-pointage-note] textarea');
    if (note !== null) {
      note.value = ' ok ';
      note.dispatchEvent(new Event('input'));
    }
    await settle();
    page.querySelector<HTMLButtonElement>('[data-point-selection]')?.click();
    await settle();
    await fixture.whenStable();

    expect(pointed).toHaveLength(1);
    expect(pointed[0]?.payload).toEqual({ orderIds: ['ord_1'], note: 'ok' });
    expect(pointed[0]?.key).toMatch(/[0-9a-f-]{36}/);
    expect(toasts).toEqual(['1 bon pointé.']);
    expect(reads()).toBe(2);
  });

  it('un refus du serveur nomme les bons fautifs, et la sélection reste', async () => {
    const refusal =
      'Rien n’est pointé : 1 bon(s) ne peuvent pas l’être — CMD-2026-0042 : un arrêt de tournée est resté ouvert.';
    const { page, pointed, settle } = await render({
      views: [viewOf([group()])],
      permissions: WRITER,
      refusePoint: refusal,
    });

    await check(page, 'ord_1', settle);
    page.querySelector<HTMLButtonElement>('[data-point-selection]')?.click();
    await settle();

    expect(page.querySelector('[data-pointage-refusal]')?.textContent).toContain('CMD-2026-0042');
    expect(page.querySelector('[data-point-selection]')?.textContent).toContain('Pointer 1 bon');

    // Le même geste, renvoyé : la même clé, l'API rend la première réponse.
    page.querySelector<HTMLButtonElement>('[data-point-selection]')?.click();
    await settle();
    expect(pointed).toHaveLength(2);
    expect(pointed[1]?.key).toBe(pointed[0]?.key);
  });

  it('« Dépointer » remet un bon à pointer', async () => {
    const { retracted, toasts, click } = await render({
      views: [viewOf([group()])],
      permissions: WRITER,
    });

    await click('[data-retract-order="ord_3"]');

    expect(retracted.map((entry) => entry.orderId)).toEqual(['ord_3']);
    expect(toasts).toEqual(['Le bon CMD-2026-0044 est de nouveau à pointer.']);
  });

  it('sans le droit d’écrire, ni case, ni « Pointer », ni « Dépointer »', async () => {
    const { page } = await render({
      views: [viewOf([group()])],
      permissions: ['b2b_accounting_adjustments:read'],
    });

    expect(page.querySelector('[data-select-order]')).toBeNull();
    expect(page.querySelector('[data-point-selection]')).toBeNull();
    expect(page.querySelector('[data-retract-order]')).toBeNull();
    expect(page.querySelector('[data-pointing-bar]')).toBeNull();
  });

  it('une facture retenue dit, en rouge, avant quand l’émettre', async () => {
    const { page } = await render({ views: [viewOf([group()], true)], permissions: WRITER });

    expect(page.querySelector('[data-retained-sentence]')?.textContent).toContain(
      'Facture retenue — à émettre avant le 31 décembre, 23h55, sinon ses livraisons partiront ' +
        'sur la facture suivante.',
    );
    // Il reste un bon à pointer : pas encore d'« Émettre ».
    expect(page.querySelector('[data-issue-closure]')).toBeNull();
  });

  it('« Émettre » sur une facture passée retenue entièrement pointée, avec le droit', async () => {
    const report: MonthlyInvoiceReportView = {
      periodClosesAt: DATA.closesAt,
      periodStartsAt: '2026-10-31T23:00:00.000Z',
      periodLabel: 'novembre 2026',
      issued: [{ payerCompanyId: 'co_1', number: 'F-2026-0042', issuedOn: '2026-12-02' }],
      blocked: [],
      alreadyInvoiced: 0,
      unbillableOrders: 0,
    };
    const ready = viewOf([group({ toPointCount: 0, orderBlockers: [] })], true);
    const { issued, toasts, click } = await render({
      views: [ready],
      permissions: [...WRITER, 'b2b_accounting:write'],
      report,
    });

    await click('[data-issue-closure]');

    expect(issued).toEqual([{ legalEntityId: 'le_1', periodClosesAt: DATA.closesAt }]);
    expect(toasts).toEqual(['Facture F-2026-0042 émise.']);
  });

  it('sans le droit de la Comptabilité, pas de bouton, et une phrase le dit', async () => {
    const ready = viewOf([group({ toPointCount: 0, orderBlockers: [] })], true);
    const { page } = await render({ views: [ready], permissions: WRITER });

    expect(page.querySelector('[data-issue-closure]')).toBeNull();
    expect(page.querySelector('[data-issue-needs-right]')?.textContent).toContain(
      'Émettre la facture demande le droit d’écrire en Comptabilité',
    );
  });

  it('se ferme sur `true` après un geste abouti, pour que la liste se relise', async () => {
    const { fixture, closed, click } = await render({
      views: [viewOf([group()])],
      permissions: WRITER,
    });

    await click('[data-retract-order="ord_3"]');
    const footer = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      'fold-panel-footer button',
    );
    footer[0]?.click();

    expect(closed).toEqual([true]);
  });

  it('« Constater l’annulation » : sur un bon pas pointé qu’aucune proposition n’attend', async () => {
    const view = viewOf([
      group({
        orders: [
          order(),
          order({ orderId: 'ord_2', orderNumber: 'CMD-2026-0043', gaps: ['proposal_pending'] }),
          order({
            orderId: 'ord_3',
            orderNumber: 'CMD-2026-0044',
            pointage: {
              pointedAt: '2026-11-28T08:30:00.000Z',
              pointedByStaffId: 'st_me',
              note: '',
            },
          }),
        ],
      }),
    ]);
    const { page } = await render({ views: [view], permissions: WRITER });

    expect(page.querySelector('[data-propose-cancellation="ord_1"]')).not.toBeNull();
    expect(page.querySelector('[data-propose-cancellation="ord_2"]')).toBeNull();
    expect(page.querySelector('[data-propose-cancellation="ord_3"]')).toBeNull();
    expect(page.querySelector('[data-order-gaps="ord_2"]')?.textContent).toContain(
      'Un rattrapage proposé attend sa validation',
    );
  });

  it('sans le droit d’écrire, pas de « Constater l’annulation »', async () => {
    const { page } = await render({
      views: [viewOf([group()])],
      permissions: ['b2b_accounting_adjustments:read'],
    });

    expect(page.querySelector('[data-propose-cancellation]')).toBeNull();
  });

  it('ouvre son dialogue par-dessus, avec les autres bons du client', async () => {
    const { opened, toasts, reads, click } = await render({
      views: [viewOf([group()])],
      permissions: WRITER,
      proposed: true,
    });

    await click('[data-propose-cancellation="ord_1"] button');

    expect(opened[0]?.component).toBe(ObservedCancellationDialog);
    expect(opened[0]?.options.stack).toBe(true);
    expect(opened[0]?.options.data).toEqual({
      orderId: 'ord_1',
      orderNumber: 'CMD-2026-0042',
      payerName: 'Café des Arts',
      keptChoices: [
        { orderId: 'ord_2', label: `CMD-2026-0043 — livré le 12 nov. 2026 — ${E}` },
        { orderId: 'ord_3', label: `CMD-2026-0044 — livré le 12 nov. 2026 — ${E}` },
      ],
    });
    expect(toasts).toEqual(['Proposée : une autre personne doit la valider.']);
    expect(reads()).toBe(2);
  });

  it('une proposition qui attend retient la facture, et le dit', async () => {
    const { page } = await render({
      views: [viewOf([group({ orderBlockers: ['adjustment_pending'] })], true)],
      permissions: WRITER,
    });

    expect(page.querySelector('[data-retained-sentence]')?.textContent).toContain(
      'Parce qu’un rattrapage proposé attend sa validation.',
    );
  });

  it('sur un bon remis, les trois gestes du livré ; sur un bon sans réception, aucun', async () => {
    const view = viewOf([
      group({
        orders: [
          order(),
          order({
            orderId: 'ord_2',
            orderNumber: 'CMD-2026-0043',
            receivedOn: null,
            gaps: ['delivery_unknown'],
          }),
        ],
      }),
    ]);
    const { page } = await render({ views: [view], permissions: WRITER });

    expect(page.querySelector('[data-propose-correction="ord_1"]')).not.toBeNull();
    expect(page.querySelector('[data-propose-supplement="ord_1"]')).not.toBeNull();
    expect(page.querySelector('[data-propose-substitution="ord_1"]')).not.toBeNull();
    expect(page.querySelector('[data-propose-correction="ord_2"]')).toBeNull();
    expect(page.querySelector('[data-propose-cancellation="ord_2"]')).not.toBeNull();
  });

  it('« Corriger le livré » ouvre son dialogue par-dessus, puis le dit et relit', async () => {
    const { opened, toasts, reads, click } = await render({
      views: [viewOf([group()])],
      permissions: WRITER,
      proposed: true,
    });

    await click('[data-propose-correction="ord_1"]');

    expect(opened[0]?.component).toBe(DeliveredCorrectionDialog);
    expect(opened[0]?.options.stack).toBe(true);
    expect(opened[0]?.options.data).toEqual({
      orderId: 'ord_1',
      orderNumber: 'CMD-2026-0042',
      payerName: 'Café des Arts',
    });
    expect(toasts).toEqual(['Proposée : une autre personne doit la valider.']);
    expect(reads()).toBe(2);
  });
});
