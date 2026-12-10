import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import type { AdminCompany } from '../admin-company';
import { WarningsPanel } from './warnings-panel';

const NOW = new Date('2026-08-14T09:00:00.000Z');

const COMPANY: Partial<AdminCompany> = {
  id: 'cmp_1',
  enseigne: 'Le Comptoir',
  raisonSociale: 'Le Comptoir SAS',
  warnings: [{ kind: 'mandat_absent', since: null }],
};

function render(): {
  host: HTMLElement;
  close: ReturnType<typeof vi.fn>;
  stable: () => Promise<void>;
} {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(WarningsPanel);
  fixture.componentRef.setInput('data', { companies: [COMPANY as AdminCompany], now: NOW });
  fixture.detectChanges();
  return { host: fixture.nativeElement as HTMLElement, close, stable: () => fixture.whenStable() };
}

describe('WarningsPanel — « À traiter » en panneau', () => {
  it('une carte par motif, qui ouvre la fiche du compte', () => {
    const { host } = render();
    const cards = host.querySelectorAll('[data-warning-card]');
    expect(cards).toHaveLength(1);
    expect(cards[0]?.querySelector('a')?.getAttribute('href')).toBe('/comptes-clients/cmp_1');
  });

  it('ouvrir une fiche ferme le panneau', async () => {
    const { host, close, stable } = render();
    host.querySelector<HTMLAnchorElement>('[data-warning-card] a')?.click();
    await stable();
    expect(close).toHaveBeenCalled();
  });
});
