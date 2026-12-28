import { TestBed } from '@angular/core/testing';
import type { FolieEventReportRevenue } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { emptyReport, report } from '../__tests__/report-fixtures';
import { ReportMoneyCard } from './report-money-card';

async function render(revenue: FolieEventReportRevenue) {
  const fixture = TestBed.createComponent(ReportMoneyCard);
  fixture.componentRef.setInput('revenue', revenue);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    root.querySelector(selector)?.textContent?.replace(/\s/gu, ' ') ?? null;
  return { root, text };
}

describe('ReportMoneyCard', () => {
  it('montre encaissé, rendu, net et à rendre tels que le serveur les donne', async () => {
    const { text } = await render(report().revenue);
    expect(text('[data-collected]')).toContain('150,00 €');
    expect(text('[data-refunded]')).toContain('5,00 €');
    expect(text('[data-net]')).toContain('145,00 €');
    expect(text('[data-to-refund]')).toContain('10,00 €');
  });

  it('par taux, déduit le décidé, nomme « Sans taux », et explique les deux nets', async () => {
    const { root, text } = await render(report().revenue);
    const rows = [...root.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('th, td')].map((cell) =>
        cell.textContent?.replace(/\s/gu, ' ').trim(),
      ),
    );
    expect(rows).toEqual([
      ['5,5 %', '120,00 €', '15,00 €', '105,00 €'],
      ['Sans taux', '30,00 €', '0,00 €', '30,00 €'],
    ]);
    expect(text('[data-two-nets]')).toContain('déjà rendu');
    expect(text('[data-by-hand]')).toBeNull();
    expect(text('[data-unticketed]')).toBeNull();
  });

  it('dit le remboursé à la main et le payé sans place, sans toucher au net', async () => {
    const { text } = await render({
      ...report().revenue,
      unticketedCents: 2500,
      refundedByHand: { purchases: 2, collectedCents: 6000 },
    });
    expect(text('[data-by-hand]')).toContain('2 commandes ont été remboursées à la main');
    expect(text('[data-by-hand]')).toContain('60,00 €');
    expect(text('[data-unticketed]')).toContain('25,00 €');
    expect(text('[data-net]')).toContain('145,00 €');
  });

  it('sans commande payée, le dit au lieu d’aligner des zéros', async () => {
    const { root, text } = await render(emptyReport().revenue);
    expect(text('fold-empty-state')).toContain('Aucune commande payée');
    expect(root.querySelector('fold-data-table')).toBeNull();
    expect(root.querySelector('[data-net]')).toBeNull();
  });
});
