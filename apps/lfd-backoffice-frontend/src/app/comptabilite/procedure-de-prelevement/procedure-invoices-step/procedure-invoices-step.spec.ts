import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CardInvoiceSignalsView } from '@lfd/contracts';
import type {
  CollectionProcedureInvoicesView,
  MonthlyClosureView,
  ProcedureOrderView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { procedureInvoices } from '../../__tests__/collection-procedure-fixture';
import { CardInvoicesService } from '../../card-invoices.service';
import { ProcedureInvoicesStep } from './procedure-invoices-step';

const CLOSURE: MonthlyClosureView = {
  periodClosesAt: '2026-10-31T23:00:00.000Z',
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

function order(
  orderId: string,
  status: ProcedureOrderView['status'],
  over: Partial<ProcedureOrderView> = {},
): ProcedureOrderView {
  return {
    orderId,
    orderNumber: `ORD-${orderId}`,
    companyName: 'Hôtel du Port',
    tradeName: 'Le Port',
    serviceDay: '2026-10-20',
    fulfillmentMethod: 'delivery',
    totalCents: 1_200,
    status,
    invoiceNumber: null,
    remainderPlannedOn: null,
    ...over,
  };
}

const MIXED = procedureInvoices({
  state: 'to_do',
  reason: 'receipts_to_confirm',
  orders: [
    order('a', 'invoiced', { invoiceNumber: 'FA-LFD-2026-000001' }),
    order('b', 'receipt_confirmed'),
    order('c', 'receipt_confirmed'),
    order('d', 'receipt_to_confirm'),
  ],
  figures: { invoiced: 1, receiptConfirmed: 2, receiptToConfirm: 1, awaitingRemainder: 0 },
  issuableCount: 2,
  closure: CLOSURE,
});

function boot(
  view: CollectionProcedureInvoicesView,
  canWrite = true,
): { fixture: ComponentFixture<ProcedureInvoicesStep>; issued: string[]; sent: string[] } {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: CardInvoicesService,
        useValue: {
          signals: (): Promise<CardInvoiceSignalsView> => Promise.resolve({ signaled: [] }),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ProcedureInvoicesStep);
  fixture.componentRef.setInput('view', view);
  fixture.componentRef.setInput('canWrite', canWrite);
  const issued: string[] = [];
  fixture.componentInstance.issue.subscribe((closesAt) => issued.push(closesAt));
  const sent: string[] = [];
  fixture.componentInstance.send.subscribe((closesAt) => sent.push(closesAt));
  fixture.detectChanges();
  return { fixture, issued, sent };
}

const root = (fixture: ComponentFixture<ProcedureInvoicesStep>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

const statuses = (host: HTMLElement): (string | null)[] =>
  Array.from(host.querySelectorAll('[data-order-status]')).map((cell) =>
    cell.getAttribute('data-order-status'),
  );

describe('l’onglet Factures de la procédure', () => {
  it('une phrase d’état unique, au vocabulaire des statuts', () => {
    const { fixture } = boot(MIXED);
    expect(root(fixture).querySelector('[data-invoices-reason]')?.textContent?.trim()).toBe(
      '1 facturée, 2 réceptions confirmées à facturer, 1 réception à confirmer.',
    );
  });

  it('tout facturé : la phrase le dit, sans bouton', () => {
    const { fixture } = boot(
      procedureInvoices({
        orders: [order('a', 'invoiced', { invoiceNumber: 'FA-LFD-2026-000001' })],
        figures: { invoiced: 1, receiptConfirmed: 0, receiptToConfirm: 0, awaitingRemainder: 0 },
        closure: CLOSURE,
      }),
    );
    const host = root(fixture);
    expect(host.querySelector('[data-invoices-reason]')?.textContent).toContain(
      'Toutes les commandes de la période sont facturées.',
    );
    expect(host.querySelector('[data-issue-invoices]')).toBeNull();
    expect(host.querySelector('[data-order-invoice]')?.textContent).toContain('FA-LFD-2026-000001');
  });

  it('un statut par ligne ; seule la réception à confirmer porte le geste', () => {
    const { fixture } = boot(MIXED);
    const host = root(fixture);
    expect(statuses(host)).toEqual([
      'invoiced',
      'receipt_confirmed',
      'receipt_confirmed',
      'receipt_to_confirm',
    ]);
    const gestures = host.querySelectorAll('[data-confirm-receipt]');
    expect(gestures).toHaveLength(1);
    expect(gestures[0]?.getAttribute('data-confirm-receipt')).toBe('d');
    expect(gestures[0]?.textContent).toContain('Confirmer la réception');
  });

  it('les chiffres clés filtrent la liste, et un second clic la rend entière', () => {
    const { fixture } = boot(MIXED);
    const host = root(fixture);
    const figure = host.querySelector<HTMLButtonElement>('[data-figure="receipt_confirmed"]');
    expect(figure?.textContent).toContain('2');
    expect(figure?.textContent).toContain('Réceptions confirmées à facturer');

    figure?.click();
    fixture.detectChanges();
    expect(statuses(host)).toEqual(['receipt_confirmed', 'receipt_confirmed']);
    expect(figure?.getAttribute('aria-pressed')).toBe('true');

    figure?.click();
    fixture.detectChanges();
    expect(statuses(host)).toHaveLength(4);
  });

  /** Décision de Hugo du 2026-10-26 : une commande en partie retirée paraît, jamais « à facturer ». */
  it('une partielle : son statut, le jour de son reste, aucun geste ni bouton', () => {
    const { fixture } = boot(
      procedureInvoices({
        state: 'partial',
        reason: 'awaiting_remainders',
        orders: [order('p', 'awaiting_remainder', { remainderPlannedOn: '2026-10-22' })],
        figures: { invoiced: 0, receiptConfirmed: 0, receiptToConfirm: 0, awaitingRemainder: 1 },
        issuableCount: 0,
        closure: CLOSURE,
      }),
    );
    const host = root(fixture);
    expect(statuses(host)).toEqual(['awaiting_remainder']);
    expect(host.querySelector('[data-order-status]')?.textContent).toContain(
      'Partielle — reste à relivrer',
    );
    expect(host.querySelector('[data-order-remainder-day]')).not.toBeNull();
    expect(host.querySelector('[data-confirm-receipt]')).toBeNull();
    expect(host.querySelector('[data-issue-invoices]')).toBeNull();
    // Décision de Hugo du 2026-10-26 : l'onglet le dit « partiel », jamais « fait ».
    const reason = host.querySelector('[data-invoices-reason]');
    expect(reason?.getAttribute('data-invoices-reason')).toBe('awaiting_remainders');
    expect(reason?.textContent).toContain(
      'Partiel — des commandes attendent leur reste : 1 partielle, reste à relivrer.',
    );
    expect(host.querySelector('[data-figure="awaiting_remainder"]')).not.toBeNull();
  });

  it('sans partielle, son chiffre ne paraît pas', () => {
    const { fixture } = boot(MIXED);
    expect(root(fixture).querySelector('[data-figure="awaiting_remainder"]')).toBeNull();
  });

  it('« Émettre les factures des réceptions confirmées (N) » émet la clôture', () => {
    const { fixture, issued } = boot(MIXED);
    const button = root(fixture).querySelector<HTMLButtonElement>('[data-issue-invoices]');
    expect(button?.textContent).toContain('Émettre les factures des réceptions confirmées (2)');

    button?.click();

    expect(issued).toEqual([CLOSURE.periodClosesAt]);
  });

  it('dit combien de factures il produira quand le serveur les a comptées', () => {
    const { fixture } = boot({ ...MIXED, upcomingInvoices: { toIssue: 3, retained: 1 } });
    const button = root(fixture).querySelector<HTMLButtonElement>('[data-issue-invoices]');
    expect(button?.textContent?.trim()).toBe('Émettre 3 factures');
  });

  it('pas de bouton à N = 0, même avec des réceptions confirmées sans jour de réception', () => {
    const { fixture } = boot({ ...MIXED, issuableCount: 0 });
    expect(root(fixture).querySelector('[data-issue-invoices]')).toBeNull();
  });

  it('pas de bouton avant l’heure d’émission, avant la mise en service, ni sans le droit d’écrire', () => {
    expect(
      root(boot({ ...MIXED, closure: { ...CLOSURE, reached: false } }).fixture).querySelector(
        '[data-issue-invoices]',
      ),
    ).toBeNull();
    expect(
      root(boot({ ...MIXED, closure: { ...CLOSURE, open: false } }).fixture).querySelector(
        '[data-issue-invoices]',
      ),
    ).toBeNull();
    expect(root(boot(MIXED, false).fixture).querySelector('[data-issue-invoices]')).toBeNull();
  });
});

describe('« Envoyer aux clients » (plan § 14)', () => {
  const TO_SEND_BASE = {
    state: 'to_do',
    reason: 'invoices_to_send',
    orders: [order('a', 'invoiced', { invoiceNumber: 'FA-LFD-2026-000001' })],
    figures: { invoiced: 1, receiptConfirmed: 0, receiptToConfirm: 0, awaitingRemainder: 0 },
    issuableCount: 0,
    closure: CLOSURE,
  } as const satisfies Partial<CollectionProcedureInvoicesView>;
  const TO_SEND = procedureInvoices({ ...TO_SEND_BASE, toSendCount: 3 });

  it('la phrase d’état dit les factures qui attendent l’envoi', () => {
    const { fixture } = boot(TO_SEND);
    expect(root(fixture).querySelector('[data-invoices-reason]')?.textContent?.trim()).toBe(
      '3 factures émises attendent d’être envoyées aux clients.',
    );
  });

  it('le bouton dit combien, et émet la clôture', () => {
    const { fixture, sent } = boot(TO_SEND);
    const button = root(fixture).querySelector<HTMLButtonElement>('[data-send-invoice-notices]');
    expect(button?.textContent?.trim()).toBe('Envoyer 3 factures aux clients');

    button?.click();

    expect(sent).toEqual([CLOSURE.periodClosesAt]);
  });

  it('au singulier pour une seule facture', () => {
    const { fixture } = boot({ ...TO_SEND, toSendCount: 1 });
    expect(root(fixture).querySelector('[data-send-invoice-notices]')?.textContent?.trim()).toBe(
      'Envoyer 1 facture aux clients',
    );
  });

  it('caché sans facture à envoyer, sans le compte, ou sans le droit d’écrire', () => {
    expect(
      root(boot({ ...TO_SEND, toSendCount: 0 }).fixture).querySelector(
        '[data-send-invoice-notices]',
      ),
    ).toBeNull();
    expect(
      root(boot(procedureInvoices(TO_SEND_BASE)).fixture).querySelector(
        '[data-send-invoice-notices]',
      ),
    ).toBeNull();
    expect(
      root(boot(TO_SEND, false).fixture).querySelector('[data-send-invoice-notices]'),
    ).toBeNull();
  });
});
