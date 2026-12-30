import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import type { CollectionBatchLineView, CollectionBatchView } from '@lfd/backoffice-contracts';

import { BatchLines, toRow } from './batch-lines';

/**
 * Ce que ces cas tiennent (plan `le-prelevement-suit-la-facture.md`) :
 * l'écart est signé, en euros, total facturé − Σ bons ; une ligne d'avant
 * l'arrêté dit qu'elle l'est, jamais zéro, et n'ouvre aucun dossier.
 */

function line(over: Partial<CollectionBatchLineView> = {}): CollectionBatchLineView {
  return {
    rank: 1,
    debtorName: 'Boulangerie du Port',
    amountCents: 10_018,
    ordersTotalCents: 10_019,
    billingStatementId: 'st_1',
    invoiceNumbers: [],
    notice: {
      kind: 'notice',
      status: 'sent',
      recipientEmail: 'compta@port.test',
      sentAt: '2026-10-02T09:01:00.000Z',
      failure: null,
    },
    ...over,
  };
}

function batchOf(lines: readonly CollectionBatchLineView[]): CollectionBatchView {
  return {
    id: 'b1',
    scheme: 'B2B',
    cycleStartsAt: '2026-08-31T22:00:00.000Z',
    cycleClosesAt: '2026-09-30T22:00:00.000Z',
    periodLabel: 'du 1er au 30 septembre 2026',
    status: 'constituted',
    constitutedAt: '2026-10-02T09:00:00.000Z',
    constitutedBy: 'staff',
    depositedAt: null,
    cancelledAt: null,
    rejection: null,
    lastDownloadedAt: null,
    lineCount: lines.length,
    orderCount: 2,
    totalCents: 10_018,
    unmandatedCompanies: [],
    payerModes: ['monthly'],
    depositable: true,
    requestedCollectionDay: '2026-10-15',
    postponedFromDay: null,
    depositDeadline: null,
    lines,
  };
}

async function render(lines: readonly CollectionBatchLineView[]): Promise<HTMLElement> {
  TestBed.configureTestingModule({ imports: [BatchLines], providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(BatchLines);
  fixture.componentRef.setInput('batch', batchOf(lines));
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('toRow', () => {
  it('écrit l’écart signé : facturé − Σ bons', () => {
    expect(toRow(line()).gap).toMatch(/^−0,01\s€$/u);
    expect(toRow(line({ amountCents: 10_021 })).gap).toMatch(/^\+0,02\s€$/u);
    expect(toRow(line({ amountCents: 10_019 })).gap).toMatch(/^0,00\s€$/u);
  });

  it('une facture libre n’a pas de bon : elle n’est pas un écart', () => {
    const row = toRow(line({ amountCents: 29_818, manualInvoicesCents: 19_800 }));

    expect(row.gap).toMatch(/^−0,01\s€$/u);
    expect(row.manual).toMatch(/^\+ 198,00\s€ de factures libres$/u);
    expect(toRow(line()).manual).toBeNull();
  });

  it('une ligne d’avant l’arrêté n’a ni Σ bons, ni écart, ni dossier — pas un zéro', () => {
    const row = toRow(line({ ordersTotalCents: null, billingStatementId: null }));

    expect(row).toMatchObject({ orders: null, gap: null, statementId: null });
    expect(row.billed).toMatch(/^100,18\s€$/u);
  });
});

describe('BatchLines', () => {
  /** Régression : deux commandes d'octobre prélevées sans que l'écran le dise (2026-12-15). */
  it('signale une ligne qui vient d’un autre cycle, et elle seule', async () => {
    const host = await render([
      line({ earlierCycle: { invoicePeriodLabels: [], uninvoicedOrderCount: 1 } }),
      line({ rank: 2, earlierCycle: null }),
    ]);

    expect(host.querySelectorAll('[data-earlier-cycle]')).toHaveLength(1);
    expect(host.querySelector('[data-earlier-cycle-origin]')?.textContent?.trim()).toBe(
      '1 commande d’un cycle passé, sans facture',
    );
  });

  it('rend Σ bons, total facturé, écart, et le lien vers le dossier de la ligne', async () => {
    const host = await render([line()]);

    expect(host.textContent).toMatch(/100,19\s€/u);
    expect(host.textContent).toMatch(/100,18\s€/u);
    expect(host.querySelector('[data-line-gap]')?.textContent).toMatch(/−0,01\s€/u);
    const link = host.querySelector<HTMLAnchorElement>('a[href]');
    expect(link?.getAttribute('href')).toBe('/comptabilite/arretes-de-facturation/st_1');
  });

  it('dit « lot d’avant l’arrêté de facturation » au lieu d’un zéro', async () => {
    const host = await render([line({ ordersTotalCents: null, billingStatementId: null })]);

    expect(host.querySelector('[data-before-statement]')?.textContent).toContain(
      'Lot d’avant l’arrêté de facturation',
    );
    expect(host.querySelector('[data-line-gap]')).toBeNull();
    expect(host.querySelector('a[href]')).toBeNull();
  });
});

describe('une ligne qui encaisse des factures émises (E4)', () => {
  const invoiced = (): CollectionBatchLineView =>
    line({
      billingStatementId: null,
      invoiceNumbers: ['FA-LFD-2026-000001', 'FA-LFD-2026-000002'],
    });

  it('cite ses factures, garde Σ bons et l’écart, et n’ouvre aucun arrêté', () => {
    expect(toRow(invoiced())).toMatchObject({
      statementId: null,
      invoiceNumbers: ['FA-LFD-2026-000001', 'FA-LFD-2026-000002'],
      gap: expect.stringMatching(/^−0,01\s€$/u) as string,
    });
  });

  it('rend les numéros dans la colonne « Pièce », sans lien d’arrêté', async () => {
    const host = await render([invoiced()]);

    expect(host.querySelector('[data-line-invoices]')?.textContent).toContain(
      'Factures FA-LFD-2026-000001, FA-LFD-2026-000002',
    );
    expect(host.querySelector('a[href]')).toBeNull();
    expect(host.querySelector('[data-before-statement]')).toBeNull();
  });
});

describe('l’avis de prélèvement de la ligne (PA2)', () => {
  const notice = (over: Partial<NonNullable<CollectionBatchLineView['notice']>> = {}) => ({
    kind: 'notice' as const,
    status: 'sent' as const,
    recipientEmail: 'compta@port.test',
    sentAt: null,
    failure: null,
    ...over,
  });

  it('envoyé, en attente, échec, non envoyable — mis en file ne se dit jamais « envoyé »', () => {
    expect(toRow(line({ notice: notice() })).notice).toMatchObject({
      label: 'Envoyé',
      variant: 'success',
      detail: 'compta@port.test',
    });
    expect(toRow(line({ notice: notice({ status: 'queued' }) })).notice.label).toBe('En attente');
    expect(
      toRow(line({ notice: notice({ status: 'failed', failure: 'rebond dur' }) })).notice,
    ).toMatchObject({ label: 'Échec', detail: 'rebond dur' });
    expect(
      toRow(line({ notice: notice({ status: 'unsendable', recipientEmail: null }) })).notice.label,
    ).toBe('Non envoyable');
  });

  it('un rectificatif et une reconduction se disent', () => {
    expect(toRow(line({ notice: notice({ kind: 'correction' }) })).notice.detail).toBe(
      'rectificatif · compta@port.test',
    );
    expect(toRow(line({ notice: notice({ kind: 'unchanged' }) })).notice.detail).toContain(
      'avis précédent maintenu',
    );
  });

  it('une ligne d’un lot d’avant les avis le dit', () => {
    expect(toRow(line({ notice: null })).notice).toMatchObject({
      label: 'Aucun avis',
      variant: 'alert',
    });
  });

  it('rend l’état de l’avis dans la colonne', async () => {
    const host = await render([line({ notice: notice({ status: 'queued' }) })]);

    expect(host.querySelector('[data-line-notice]')?.textContent).toContain('En attente');
  });
});
