import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { BlockedRevenueView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { CollectionProcedureService } from '../../collection-procedure.service';
import { BlockedRevenueCard } from './blocked-revenue-card';

const NOTHING: BlockedRevenueView = {
  notInvoicedCents: 0,
  notCollectableCents: 0,
  blockedCents: 0,
  upcomingCents: 0,
  lines: [],
  collectionJudged: true,
};

async function render(
  blockedRevenue: () => Promise<BlockedRevenueView>,
): Promise<ComponentFixture<BlockedRevenueCard>> {
  TestBed.configureTestingModule({
    imports: [BlockedRevenueCard],
    providers: [
      provideRouter([]),
      { provide: CollectionProcedureService, useValue: { blockedRevenue } },
    ],
  });
  const fixture = TestBed.createComponent(BlockedRevenueCard);
  fixture.componentRef.setInput('entityId', 'le1');
  await fixture.whenStable();
  return fixture;
}

const host = (fixture: ComponentFixture<BlockedRevenueCard>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

describe('la carte « Argent bloqué »', () => {
  it('le total du serveur, puis chaque raison avec ses clients', async () => {
    const fixture = await render(() =>
      Promise.resolve({
        ...NOTHING,
        notCollectableCents: 120_000,
        blockedCents: 120_000,
        upcomingCents: 5_000,
        lines: [
          {
            stage: 'not_collectable',
            reason: 'no_mandate',
            amountCents: 120_000,
            clients: [{ companyId: 'c1', name: 'Chalet Arolle', amountCents: 120_000 }],
          },
          {
            stage: 'upcoming',
            reason: 'no_mandate',
            amountCents: 5_000,
            clients: [{ companyId: 'c2', name: 'Le Refuge', amountCents: 5_000 }],
          },
        ],
      }),
    );
    expect(host(fixture).querySelector('[data-blocked-total]')?.textContent).toMatch(/1.200,00/);
    const stages = [...host(fixture).querySelectorAll('[data-stage]')];
    expect(stages.map((node) => node.getAttribute('data-stage'))).toEqual([
      'not_collectable',
      'upcoming',
    ]);
    expect(stages[0]?.textContent).toContain('faire signer le mandat');
    expect(stages[0]?.querySelector('a')?.getAttribute('href')).toBe(
      '/comptes-clients/c1/facturation',
    );
  });

  it('rien de bloqué se dit', async () => {
    const fixture = await render(() => Promise.resolve(NOTHING));
    expect(host(fixture).textContent).toContain('Rien n’est bloqué');
  });

  it('une panne ne montre jamais un zéro', async () => {
    const fixture = await render(() => Promise.reject(new Error('panne')));
    expect(host(fixture).querySelector('[data-blocked-error]')).not.toBeNull();
    expect(host(fixture).querySelector('[data-blocked-total]')).toBeNull();
  });
});
