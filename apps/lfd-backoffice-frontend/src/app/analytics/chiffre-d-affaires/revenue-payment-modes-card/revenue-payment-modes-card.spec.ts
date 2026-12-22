import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type {
  RevenuePaymentModeGrain,
  RevenuePaymentModePeriod,
  RevenuePaymentModesTrendView,
  RevenuePaymentModesView,
  RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { Chart, type ChartOption } from '../../../shared/chart/chart';
import { RevenueService } from '../revenue.service';
import { RevenuePaymentModesCard } from './revenue-payment-modes-card';

/** jsdom n'a pas de canvas : le graphe est doublé, et montre ses séries. */
@Component({ selector: 'app-chart', template: '{{ series() }}' })
class ChartStub {
  readonly option = input.required<ChartOption>();
  readonly height = input('');
  protected series(): string {
    const { series } = this.option();
    return (Array.isArray(series) ? series : [])
      .map((one) => `${String(one.name)} ${JSON.stringify(one.data)}`)
      .join(' | ');
  }
}

const PERIOD: RevenuePaymentModePeriod = {
  from: '2026-12-01',
  to: '2026-12-22',
  accounts: 4,
  revenueHtCents: 100_000,
  shares: [
    { mode: 'sepa_debit', accounts: 3, revenueHtCents: 40_000 },
    { mode: 'bank_transfer', accounts: 1, revenueHtCents: 60_000 },
    { mode: 'card', accounts: 0, revenueHtCents: 0 },
    { mode: 'card_link', accounts: 0, revenueHtCents: 0 },
    { mode: 'unconfirmed', accounts: 0, revenueHtCents: 0 },
  ],
};

class FakeApi {
  readonly asked: (readonly [RevenuePeriodKey, string | null])[] = [];
  readonly grains: RevenuePaymentModeGrain[] = [];
  failing = false;
  paymentModes(period: RevenuePeriodKey, month: string | null): Promise<RevenuePaymentModesView> {
    this.asked.push([period, month]);
    return this.failing
      ? Promise.reject(new Error('panne'))
      : Promise.resolve({ period, current: PERIOD, previous: { ...PERIOD, revenueHtCents: 0 } });
  }
  paymentModesTrend(grain: RevenuePaymentModeGrain): Promise<RevenuePaymentModesTrendView> {
    this.grains.push(grain);
    return Promise.resolve({ grain, bars: [PERIOD] });
  }
}

async function render(api: FakeApi) {
  TestBed.configureTestingModule({
    imports: [RevenuePaymentModesCard],
    providers: [{ provide: RevenueService, useValue: api }],
  });
  TestBed.overrideComponent(RevenuePaymentModesCard, {
    remove: { imports: [Chart] },
    add: { imports: [ChartStub] },
  });
  const fixture = TestBed.createComponent(RevenuePaymentModesCard);
  fixture.componentRef.setInput('period', 'month');
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const press = async (label: string): Promise<void> => {
    [...host.querySelectorAll<HTMLElement>('fold-view-toggle button')]
      .find((button) => button.textContent?.trim() === label)
      ?.click();
    await fixture.whenStable();
  };
  const charts = () => [...host.querySelectorAll('app-chart')].map((one) => one.textContent);
  return { fixture, host, press, charts };
}

describe('RevenuePaymentModesCard', () => {
  it('chiffre chaque mode en comptes et en CA, et montre les deux barres', async () => {
    const { host, charts } = await render(new FakeApi());
    const text = (host.textContent ?? '').replace(/\s+/gu, ' ');

    expect(text).toContain('Virement bancaire');
    expect(text).toContain('75 %');
    expect(text).toContain('600,00 €');
    // CA d'abord dans les données : l'axe se lit de bas en haut.
    expect(charts()[0]).toBe('Prélèvement SEPA [40,75] | Virement bancaire [60,25]');
  });

  it('passe des comptes au CA sans relire, et relit au changement de pas', async () => {
    const api = new FakeApi();
    const { press, charts } = await render(api);
    expect(charts()[1]).toBe('Prélèvement SEPA [75] | Virement bancaire [25]');

    await press('CA HT');
    expect(charts()[1]).toBe('Prélèvement SEPA [40] | Virement bancaire [60]');
    expect(api.grains).toEqual(['month']);

    await press('Semaines');
    expect(api.grains).toEqual(['month', 'week']);
  });

  it('suit la période de la page, sans relire l’évolution', async () => {
    const api = new FakeApi();
    const { fixture } = await render(api);
    fixture.componentRef.setInput('month', '2026-11');
    await fixture.whenStable();

    expect(api.asked).toEqual([
      ['month', null],
      ['month', '2026-11'],
    ]);
    expect(api.grains).toEqual(['month']);
  });

  it('dit la panne de la répartition sans perdre l’évolution', async () => {
    const api = new FakeApi();
    api.failing = true;
    const { host, charts } = await render(api);

    expect(host.textContent).toContain('Impossible de charger les modes de paiement');
    expect(charts()).toHaveLength(1);
  });
});
