import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { FlowRateView, FlowRateWeekView } from '@lfd/contracts';
import { FoldListboxComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { parisToday } from '../../../shared/paris-today';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { flowRatePeriodBounds, type FlowRatePeriod } from '../../flow-rate-wording';
import { FlowRateCurve } from '../flow-rate-curve/flow-rate-curve';
import { FlowRateCard } from './flow-rate-card';

/**
 * La carte dit le taux avec ses comptes, et ne le dit jamais quand il n'a
 * rien compté : « non mesurée » plutôt que 100 %, « aucune commande servie »
 * plutôt que 0 %. Une relecture ratée laisse la vue d'avant à l'écran.
 *
 * Les jours sont le SUJET de ces cas et ne sont comparés qu'entre eux (la
 * vue est une fixture, jamais confrontée à l'horloge) : ils restent absolus.
 */
const COUNTS = { served: 0, adjusted: 0, suffering: 0, passed: 0, rate: null } as const;

function week(weekStart: string, over: Partial<FlowRateWeekView> = {}): FlowRateWeekView {
  return { weekStart, measured: true, ...COUNTS, ...over };
}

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
    detail: {
      byGesture: [
        { gesture: 'handover_recorded', gestures: 7, orders: 6 },
        { gesture: 'stop_teleported', gestures: 1, orders: 1 },
      ],
      byReason: [{ reasonCode: 'scan_missed', gestures: 8, orders: 7 }],
      byFulfillment: [
        { fulfillment: 'pickup', served: 100, adjusted: 4, suffering: 2, passed: 94, rate: 94 },
        { fulfillment: 'delivery', served: 84, adjusted: 5, suffering: 4, passed: 75, rate: 89 },
      ],
      bySettlement: [
        { settlement: 'account', served: 150, adjusted: 7, suffering: 5, passed: 138, rate: 92 },
        { settlement: 'card', served: 34, adjusted: 2, suffering: 1, passed: 31, rate: 91 },
        { settlement: 'shop_till', ...COUNTS },
      ],
    },
    curve: [
      week('2026-11-16', { served: 40, adjusted: 2, suffering: 1, passed: 37, rate: 93 }),
      week('2026-11-23'),
    ],
    ...over,
  };
}

interface FakeAdjustments {
  readonly calls: { from: string; to: string }[];
  flowRate(from: string, to: string): Promise<FlowRateView>;
}

function fakeApi(answers: readonly (FlowRateView | Error)[]): FakeAdjustments {
  const queue = [...answers];
  const calls: { from: string; to: string }[] = [];
  return {
    calls,
    flowRate(from: string, to: string): Promise<FlowRateView> {
      calls.push({ from, to });
      const next = queue.shift() ?? answers[answers.length - 1];
      return next instanceof Error || next === undefined
        ? Promise.reject(next ?? new Error('aucune réponse'))
        : Promise.resolve(next);
    },
  };
}

async function render(
  api: FakeAdjustments,
): Promise<{ fixture: ComponentFixture<FlowRateCard>; page: HTMLElement }> {
  TestBed.configureTestingModule({
    imports: [FlowRateCard],
    providers: [{ provide: AccountingAdjustmentsService, useValue: api }],
  });
  // ECharts peint sur un canevas que jsdom n'a pas : la courbe garde sa liste
  // lue à l'écran, sans le graphe.
  TestBed.overrideComponent(FlowRateCurve, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
  const fixture = TestBed.createComponent(FlowRateCard);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, page: fixture.nativeElement as HTMLElement };
}

async function choose(
  fixture: ComponentFixture<FlowRateCard>,
  period: FlowRatePeriod,
): Promise<void> {
  const listbox = fixture.debugElement.query(By.directive(FoldListboxComponent))
    .componentInstance as FoldListboxComponent<FlowRatePeriod>;
  listbox.selectionChange.emit(period);
  await fixture.whenStable();
  fixture.detectChanges();
}

const text = (page: HTMLElement, selector: string): string =>
  page.querySelector(selector)?.textContent?.trim() ?? '';

describe('FlowRateCard', () => {
  it('lit le mois en cours, et dit le taux avec ses trois comptes', async () => {
    const api = fakeApi([flowRate()]);
    const { page } = await render(api);

    expect(api.calls).toEqual([flowRatePeriodBounds('this-month', parisToday())]);
    expect(text(page, '[data-flow-rate-value]')).toBe('92\u00a0%');
    expect(text(page, '[data-flow-rate-counts]')).toBe(
      '184 commandes servies · 9 rattrapées · 6 en souffrance · 169 passées',
    );
    expect(page.textContent).toContain('Commandes du 1er novembre 2026 au 28 novembre 2026');
    expect(page.querySelector('[data-flow-rate-since]')).toBeNull();
  });

  it('🔴 une période d’avant la mesure se dit « non mesurée », jamais 100 %', async () => {
    const api = fakeApi([
      flowRate({ measured: false, counted: null, ...COUNTS, measuredFrom: '2026-11-29' }),
    ]);
    const { page } = await render(api);

    expect(page.querySelector('[data-flow-rate-unmeasured]')?.textContent).toContain('Non mesurée');
    expect(page.textContent).toContain('29 novembre 2026');
    expect(page.textContent).not.toContain('100\u00a0%');
    expect(page.querySelector('[data-flow-rate-value]')).toBeNull();
    expect(page.querySelector('[data-flow-rate-detail]')).toBeNull();
  });

  it('🔴 aucune commande servie se dit en clair, jamais « 0 % »', async () => {
    const api = fakeApi([
      flowRate({ ...COUNTS, counted: { from: '2026-11-01', to: '2026-11-01' } }),
    ]);
    const { page } = await render(api);

    expect(page.querySelector('[data-flow-rate-none-served]')?.textContent).toContain(
      'Aucune commande servie',
    );
    expect(page.querySelector('[data-flow-rate-value]')).toBeNull();
    expect(page.textContent).not.toContain('0\u00a0%');
  });

  it('une période bornée au jour de mesure dit « mesuré depuis le … »', async () => {
    const api = fakeApi([
      flowRate({ measuredFrom: '2026-11-12', counted: { from: '2026-11-12', to: '2026-11-29' } }),
    ]);
    const { page } = await render(api);

    expect(text(page, '[data-flow-rate-since]')).toBe('Mesuré depuis le 12 novembre 2026');
  });

  it('le dépliant montre le détail, et un geste inconnu par sa valeur brute', async () => {
    const api = fakeApi([flowRate()]);
    const { fixture, page } = await render(api);

    page.querySelector<HTMLButtonElement>('[data-flow-rate-detail] button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const detail = page.querySelector('[data-flow-rate-detail]')?.textContent ?? '';
    expect(detail).toContain('Retrait enregistré après coup');
    expect(detail).toContain('stop_teleported');
    expect(detail).toContain('Scan raté');
    expect(detail).toContain('Livraison en tournée');
    expect(detail).toContain('Carte en ligne');
  });

  it('changer de période relit ses bornes', async () => {
    const api = fakeApi([flowRate(), flowRate({ from: '2026-10-01', to: '2026-11-01' })]);
    const { fixture } = await render(api);

    await choose(fixture, 'last-month');

    expect(api.calls[1]).toEqual(flowRatePeriodBounds('last-month', parisToday()));
  });

  it('une lecture ratée montre l’état d’échec et propose de relire', async () => {
    const api = fakeApi([new Error('panne'), flowRate()]);
    const { fixture, page } = await render(api);

    expect(page.textContent).toContain('Impossible de lire le taux');
    page.querySelector<HTMLButtonElement>('fold-empty-state button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text(page, '[data-flow-rate-value]')).toBe('92\u00a0%');
  });

  it('une relecture ratée garde la vue d’avant, sous ses propres jours', async () => {
    const api = fakeApi([flowRate(), new Error('panne')]);
    const { fixture, page } = await render(api);

    await choose(fixture, 'twelve-weeks');

    expect(page.querySelector('[data-flow-rate-partial-error]')).not.toBeNull();
    expect(text(page, '[data-flow-rate-value]')).toBe('92\u00a0%');
    expect(page.textContent).toContain('Commandes du 1er novembre 2026 au 28 novembre 2026');
  });
});
