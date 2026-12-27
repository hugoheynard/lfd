import { TestBed } from '@angular/core/testing';
import type { PortfolioMetricsView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PortfolioBar } from './portfolio-bar';

const METRICS: PortfolioMetricsView = {
  activeCompanies: 12,
  activeSubAccounts: 5,
  activatedLast30d: 0,
  activatedSubAccountsLast30d: 0,
  pulse: { growing: 0, flat: 0, shrinking: 0 },
  failedPayments: 0,
};

async function firstTile(metrics: Partial<PortfolioMetricsView>): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(PortfolioBar);
  fixture.componentRef.setInput('metrics', { ...METRICS, ...metrics });
  await fixture.whenStable();
  const tile = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.pb-tile');
  if (tile === null) throw new Error('tuile absente');
  return tile;
}

const words = (element: Element | null): string =>
  element?.textContent?.replace(/\s+/gu, ' ').trim() ?? '';

describe('PortfolioBar — les comptes actifs', () => {
  it('montre les sous-comptes à part du nombre de comptes', async () => {
    const tile = await firstTile({});

    expect(words(tile.querySelector('.pb-value'))).toBe('12');
    expect(words(tile.querySelector('.pb-sub'))).toBe('5 sous-comptes');
  });

  it('distingue les entrées de comptes et de sous-comptes', async () => {
    const tile = await firstTile({ activatedLast30d: 3, activatedSubAccountsLast30d: 1 });

    expect(words(tile.querySelector('.pb-note'))).toBe('+3 comptes sur 30 jours · +1 sous-compte');
  });

  it('dit qu’aucun compte n’est entré quand seuls des sous-comptes le sont', async () => {
    const tile = await firstTile({ activatedSubAccountsLast30d: 2 });

    expect(words(tile.querySelector('.pb-note'))).toBe(
      'Aucun nouveau compte sur 30 jours · +2 sous-comptes',
    );
  });
});
