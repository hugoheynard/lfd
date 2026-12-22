import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { ShopTillOrdersReportView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { ShopTillOrdersService } from '../shop-till-orders.service';
import { ShopTillOrdersPage } from './shop-till-orders-page';

const DAY = {
  day: '2026-11-20',
  siteId: 's1',
  pickupLabel: 'Boutique',
  orderedTtcCents: 3000,
  orderedCount: 3,
  handedOverTtcCents: 2000,
  handedOverCount: 2,
  notCollectedTtcCents: 1000,
  notCollectedCount: 1,
};

const REPORT: ShopTillOrdersReportView = {
  from: '2026-11-01',
  to: '2026-11-20',
  rows: [DAY],
  groups: [
    { mode: 'shop_till', appName: null, rows: [DAY] },
    { mode: 'shop_till_prepaid', appName: null, rows: [{ ...DAY, pickupLabel: 'Atelier' }] },
    { mode: 'third_party_app', appName: 'Uber Eats', rows: [DAY] },
  ],
};

async function mount(
  report: ReturnType<typeof vi.fn>,
): Promise<ComponentFixture<ShopTillOrdersPage>> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: ShopTillOrdersService, useValue: { report } }],
  });
  const fixture = TestBed.createComponent(ShopTillOrdersPage);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const text = (f: ComponentFixture<ShopTillOrdersPage>) =>
  ((f.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/gu, ' ');

describe('ShopTillOrdersPage — réglées hors système', () => {
  it('lit les groupes : une carte par mode, puis par application', async () => {
    const fixture = await mount(vi.fn(() => Promise.resolve(REPORT)));
    const cards = (fixture.nativeElement as HTMLElement).querySelectorAll('[data-outside-group]');
    expect(cards).toHaveLength(3);
    expect(cards[0]?.textContent).toContain('Paiement boutique à la réception');
    expect(cards[1]?.textContent).toContain('Prépaiement boutique');
    expect(cards[1]?.textContent).toContain('Atelier');
    expect(cards[2]?.textContent).toContain('Prépaiement application tierce — Uber Eats');
  });

  it('dit le vide quand aucun groupe ne revient, même si `rows` porte encore des lignes', async () => {
    const fixture = await mount(vi.fn(() => Promise.resolve({ ...REPORT, groups: [] })));
    expect(text(fixture)).toContain('Aucune commande sur la période');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-outside-group]')).toBeNull();
  });

  it('montre commandé, remis et non retirées, jamais « encaissé »', async () => {
    const fixture = await mount(vi.fn(() => Promise.resolve(REPORT)));
    expect(text(fixture)).toContain('Commandé TTC');
    expect(text(fixture)).toContain('Remis TTC');
    expect(text(fixture)).toContain('Non retirées TTC');
    expect(text(fixture)).toContain('Boutique');
    expect(text(fixture).toLowerCase()).not.toContain('encaissé ttc');
  });

  it('dit tel quel le refus de la période', async () => {
    const refusal = new HttpErrorResponse({
      status: 400,
      error: { code: 'growth.period', message: 'Au plus 366 jours.' },
    });
    const fixture = await mount(vi.fn(() => Promise.reject(refusal)));
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-period-refusal]')?.textContent,
    ).toContain('Au plus 366 jours.');
  });
});
