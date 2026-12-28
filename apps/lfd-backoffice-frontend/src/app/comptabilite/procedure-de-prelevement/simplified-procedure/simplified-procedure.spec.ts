import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  CollectionBatchView,
  CollectionProcedureView,
  MonthlyClosureView,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { NotifyService } from '../../../notify.service';
import {
  procedureBatch,
  procedureInvoices,
  procedureView,
} from '../../__tests__/collection-procedure-fixture';
import { CardInvoicesService } from '../../card-invoices.service';
import { CollectionBatchGestures } from '../../collection-batch-gestures';
import { CollectionBatchesService } from '../../collection-batches.service';
import { CollectionProcedureService } from '../../collection-procedure.service';
import { CollectionReturnsService } from '../../collection-returns.service';
import { MonthlyInvoicesService } from '../../monthly-invoices.service';
import type { ProcedureConfirmData } from '../procedure-confirm-panel/procedure-confirm-panel';
import { SimplifiedProcedure } from './simplified-procedure';

const CLOSES_AT = '2026-10-31T23:00:00.000Z';

const CLOSURE: MonthlyClosureView = {
  periodClosesAt: CLOSES_AT,
  periodStartsAt: '2026-09-30T22:00:00.000Z',
  periodLabel: 'du 1er au 31 octobre 2026',
  modes: ['monthly'],
  issuableFrom: '2026-10-31T22:55:00.000Z',
  reached: true,
  floorAt: '2026-01-01T00:00:00.000Z',
  open: true,
  invoices: [],
  signaled: [],
  autopilotRun: null,
  batches: [],
};

const lot = (over: Partial<CollectionBatchView> = {}): CollectionBatchView => ({
  id: 'b1',
  scheme: 'B2B',
  cycleStartsAt: '2026-09-30T22:00:00.000Z',
  cycleClosesAt: CLOSES_AT,
  periodLabel: 'du 1er au 31 octobre 2026',
  payerModes: ['monthly'],
  status: 'constituted',
  constitutedAt: CLOSES_AT,
  constitutedBy: 'staff',
  depositedAt: null,
  cancelledAt: null,
  rejection: null,
  lastDownloadedAt: null,
  lineCount: 2,
  orderCount: 3,
  totalCents: 11_300,
  unmandatedCompanies: [],
  depositable: true,
  requestedCollectionDay: '2026-11-16',
  postponedFromDay: null,
  depositDeadline: null,
  lines: [],
  ...over,
});

/** À émettre : deux factures, puis le fichier. */
const TO_EMIT = procedureView({
  procedureBatches: [],
  followed: null,
  toPrepare: { procedureId: 'le1~2026-11-01', closesAt: CLOSES_AT, periodLabel: 'octobre' },
  invoices: procedureInvoices({
    state: 'to_do',
    issuableCount: 3,
    upcomingInvoices: { toIssue: 2, retained: 0 },
    closure: CLOSURE,
  }),
});
/** Les factures sont émises, leurs e-mails et le fichier attendent. */
const ISSUED = {
  ...TO_EMIT,
  invoices: procedureInvoices({ toSendCount: 2, closure: CLOSURE }),
};
const PREPARED = procedureView({ invoices: procedureInvoices({ closure: CLOSURE }) });

interface Scene {
  /** L'état affiché, puis ceux que rendent les relectures, dans l'ordre. */
  readonly views: readonly CollectionProcedureView[];
  readonly batches?: readonly CollectionBatchView[];
  readonly blocked?: readonly string[];
  readonly answer?: boolean;
  readonly canWrite?: boolean;
  readonly sendRefused?: boolean;
}

async function render(scene: Scene) {
  const calls: string[] = [];
  const asked: ProcedureConfirmData[] = [];
  let rank = 0;
  const called =
    (name: string, result: unknown = undefined) =>
    (...args: readonly unknown[]) => {
      calls.push([name, ...args.filter((arg) => arg === CLOSES_AT || arg === true)].join(' '));
      return Promise.resolve(result);
    };
  TestBed.configureTestingModule({
    imports: [SimplifiedProcedure],
    providers: [
      provideRouter([]),
      CollectionBatchGestures,
      {
        provide: CollectionBatchesService,
        useValue: {
          constitute: called('préparer', { batchIds: ['b1'] }),
          sendClosure: scene.sendRefused
            ? () => Promise.reject(new Error('refus'))
            : called('envoyer'),
          redoClosure: called('refaire', { batchIds: ['b2'] }),
          neverSent: called('jamais envoyé'),
          file: called('fichier', { blob: new Blob(['x']), fileName: 'f.xml' }),
        },
      },
      {
        provide: CollectionProcedureService,
        useValue: {
          sendInvoiceNotices: called('e-mails'),
          invoicesTable: () => Promise.resolve({ rows: [], balance: null }),
        },
      },
      {
        provide: MonthlyInvoicesService,
        useValue: {
          issue: called('factures', {
            issued: [],
            blocked: (scene.blocked ?? []).map((message) => ({ payerCompanyId: 'c1', message })),
            alreadyInvoiced: 0,
            unbillableOrders: 0,
          }),
        },
      },
      {
        provide: CardInvoicesService,
        useValue: { signals: () => Promise.resolve({ signaled: [] }) },
      },
      {
        provide: CollectionReturnsService,
        useValue: { ofBatch: () => Promise.resolve({ returns: [], reasons: [] }) },
      },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (_panel: unknown, options: { data: ProcedureConfirmData }) => {
            asked.push(options.data);
            return { closed: Promise.resolve(scene.answer ?? true) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(SimplifiedProcedure);
  const view = (): CollectionProcedureView =>
    scene.views[Math.min(rank, scene.views.length - 1)] ?? TO_EMIT;
  fixture.componentRef.setInput('view', view());
  fixture.componentRef.setInput('batches', scene.batches ?? []);
  fixture.componentRef.setInput('canWrite', scene.canWrite ?? true);
  fixture.componentRef.setInput('refresh', () => {
    rank += 1;
    fixture.componentRef.setInput('view', view());
    return Promise.resolve(view());
  });
  await settle(fixture);
  return { fixture, calls, asked };
}

async function settle(fixture: ComponentFixture<SimplifiedProcedure>): Promise<void> {
  for (let tick = 0; tick < 8; tick += 1) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
}

const host = (fixture: ComponentFixture<SimplifiedProcedure>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

async function click(fixture: ComponentFixture<SimplifiedProcedure>, at: string): Promise<void> {
  host(fixture).querySelector<HTMLButtonElement>(at)?.click();
  await settle(fixture);
}

describe('la procédure simplifiée', () => {
  it('« Émettre » enchaîne les factures, leurs e-mails, puis le fichier de CETTE clôture', async () => {
    const { fixture, calls } = await render({ views: [TO_EMIT, ISSUED] });
    await click(fixture, '[data-emit]');
    expect(calls).toEqual(['factures', `e-mails ${CLOSES_AT}`, `préparer ${CLOSES_AT}`]);
  });

  it('s’arrête avant le fichier quand une facture est refusée, et dit pourquoi', async () => {
    const { fixture, calls } = await render({
      views: [TO_EMIT, ISSUED],
      blocked: ['SIREN manquant.'],
    });
    await click(fixture, '[data-emit]');
    expect(calls).toEqual(['factures']);
    expect(host(fixture).querySelector('[data-stopped]')?.textContent).toContain('SIREN manquant.');
  });

  it('dit avant d’émettre que des factures retenues attendront', async () => {
    const view = {
      ...TO_EMIT,
      invoices: { ...TO_EMIT.invoices, upcomingInvoices: { toIssue: 2, retained: 1 } },
    };
    const { fixture, asked, calls } = await render({ views: [view], answer: false });
    await click(fixture, '[data-emit]');
    expect(asked[0]?.confirmLabel).toBe('Émettre sans elles');
    expect(calls).toEqual([]);
  });

  it('télécharger marque envoyé D’ABORD, puis sort le fichier', async () => {
    const { fixture, calls } = await render({ views: [PREPARED], batches: [lot()] });
    await click(fixture, '[data-send]');
    expect(calls).toEqual([`envoyer ${CLOSES_AT}`, 'fichier']);
  });

  it('envoi refusé : aucun fichier ne sort', async () => {
    const { fixture, calls } = await render({
      views: [PREPARED],
      batches: [lot()],
      sendRefused: true,
    });
    await click(fixture, '[data-send]');
    expect(calls).toEqual([]);
    expect(host(fixture).querySelector('[data-simplified-error]')).not.toBeNull();
  });

  it('refaire un fichier déjà téléchargé demande d’avoir vérifié sur CENET', async () => {
    const { fixture, calls, asked } = await render({
      views: [PREPARED],
      batches: [lot({ lastDownloadedAt: CLOSES_AT })],
    });
    await click(fixture, '[data-redo]');
    expect(asked[0]?.attestation).toContain('CENET');
    expect(calls).toEqual([`refaire ${CLOSES_AT} true`]);
  });

  it('envoyé : il se retélécharge, ou se dit jamais parti, avec attestation', async () => {
    const { fixture, calls, asked } = await render({
      views: [
        procedureView({
          procedureBatches: [procedureBatch({ status: 'deposited' })],
          invoices: procedureInvoices({ closure: CLOSURE }),
        }),
      ],
      batches: [lot({ status: 'deposited', depositedAt: CLOSES_AT })],
    });
    expect(host(fixture).querySelector('[data-stage]')?.getAttribute('data-stage')).toBe('sent');
    await click(fixture, '[data-download-again]');
    await click(fixture, '[data-never-sent]');
    expect(calls).toEqual(['fichier', 'jamais envoyé']);
    expect(asked[0]?.attestation).toContain('CENET');
  });

  it('sans le droit d’écrire, aucun geste', async () => {
    const { fixture } = await render({ views: [TO_EMIT], canWrite: false });
    expect(host(fixture).querySelector('[data-emit]')).toBeNull();
  });
});
