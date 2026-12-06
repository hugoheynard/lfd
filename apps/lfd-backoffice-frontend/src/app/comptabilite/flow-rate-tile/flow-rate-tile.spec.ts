import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FlowRateView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { parisToday } from '../../shared/paris-today';
import { AccountingAdjustmentsService } from '../accounting-adjustments.service';
import { flowRatePeriodBounds } from '../../commandes/rattrapages/flow-rate-wording';
import { FlowRateTile } from './flow-rate-tile';

/**
 * La tuile ne se montre — ni ne lit — qu'avec le droit des rattrapages ; elle
 * dit le taux du mois avec ses comptes, et son échec ne coûte que sa phrase.
 *
 * La vue est une fixture : ses jours ne sont comparés qu'entre eux.
 */
const NO_COUNTS = { served: 0, adjusted: 0, suffering: 0, passed: 0, rate: null } as const;

function flowRate(over: Partial<FlowRateView> = {}): FlowRateView {
  return {
    from: '2026-11-01',
    to: '2026-12-01',
    measuredFrom: '2026-10-01',
    measured: true,
    counted: { from: '2026-11-01', to: '2026-11-29' },
    served: 184,
    adjusted: 9,
    suffering: 6,
    passed: 169,
    rate: 92,
    detail: { byGesture: [], byReason: [], byFulfillment: [], bySettlement: [] },
    curve: [],
    ...over,
  };
}

async function render(
  permissions: readonly StaffPermission[],
  answer: () => Promise<FlowRateView>,
): Promise<{
  page: HTMLElement;
  calls: { from: string; to: string }[];
  retry: () => Promise<void>;
}> {
  const calls: { from: string; to: string }[] = [];
  TestBed.configureTestingModule({
    imports: [FlowRateTile],
    providers: [
      provideRouter([]),
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          flowRate: (from: string, to: string) => {
            calls.push({ from, to });
            return answer();
          },
        },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(FlowRateTile);
  await fixture.whenStable();
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  return {
    page,
    calls,
    retry: async () => {
      page.querySelector<HTMLButtonElement>('[data-flow-rate-tile-error] button')?.click();
      await fixture.whenStable();
      fixture.detectChanges();
    },
  };
}

const READ: readonly StaffPermission[] = ['b2b_accounting_adjustments:read'];

describe('FlowRateTile', () => {
  it('🔴 sans le droit des rattrapages, rien ne s’affiche et rien n’est lu', async () => {
    const { page, calls } = await render(['b2b_accounting:read'], () =>
      Promise.resolve(flowRate()),
    );

    expect(page.querySelector('[data-flow-rate-tile]')).toBeNull();
    expect(calls).toEqual([]);
  });

  it('dit le taux du mois avec ses comptes, et ouvre son détail en panneau', async () => {
    const { page, calls } = await render(READ, () => Promise.resolve(flowRate()));

    expect(calls).toEqual([flowRatePeriodBounds('this-month', parisToday())]);
    expect(page.querySelector('[data-flow-rate-tile-value]')?.textContent?.trim()).toBe('92 %');
    expect(page.querySelector('[data-flow-rate-tile-counts]')?.textContent?.trim()).toBe(
      '184 commandes servies · 9 rattrapées · 6 en souffrance · 169 passées',
    );
    expect(page.querySelector('[data-flow-rate-open]')?.textContent).toContain(
      'Voir les statistiques',
    );
  });

  it('🔴 un mois non mesuré, ou sans commande servie, ne dit ni 100 % ni 0 %', async () => {
    const unmeasured = await render(READ, () =>
      Promise.resolve(flowRate({ measured: false, counted: null, ...NO_COUNTS })),
    );
    expect(unmeasured.page.textContent).toContain('Non mesurée');
    expect(unmeasured.page.querySelector('[data-flow-rate-tile-value]')).toBeNull();

    TestBed.resetTestingModule();
    const empty = await render(READ, () => Promise.resolve(flowRate({ ...NO_COUNTS })));
    expect(empty.page.textContent).toContain('Aucune commande servie');
    expect(empty.page.textContent).not.toContain('0 %');
  });

  it('🔴 une lecture ratée coûte sa phrase, pas la tuile, et se relit', async () => {
    let fail = true;
    const { page, retry } = await render(READ, () =>
      fail ? Promise.reject(new Error('panne')) : Promise.resolve(flowRate()),
    );

    expect(page.querySelector('[data-flow-rate-tile-error]')).not.toBeNull();
    expect(page.querySelector('[data-flow-rate-open]')?.textContent).toContain(
      'Voir les statistiques',
    );

    fail = false;
    await retry();
    expect(page.querySelector('[data-flow-rate-tile-value]')?.textContent?.trim()).toBe('92 %');
  });
});
