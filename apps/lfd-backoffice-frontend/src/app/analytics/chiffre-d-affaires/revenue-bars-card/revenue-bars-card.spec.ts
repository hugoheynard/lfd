import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { RevenueBarsView, RevenueGrain } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { Chart, type ChartOption } from '../../../shared/chart/chart';
import { RevenueService } from '../revenue.service';
import { RevenueBarsCard } from './revenue-bars-card';

/** jsdom n'a pas de canvas : le graphe est doublé, et montre le nom de ses séries. */
@Component({ selector: 'app-chart', template: '{{ names() }}' })
class ChartStub {
  readonly option = input.required<ChartOption>();
  readonly height = input('');
  protected names(): string {
    const { series } = this.option();
    return (Array.isArray(series) ? series : []).map((one) => String(one.name)).join(', ');
  }
}

class FakeApi {
  readonly asked: RevenueGrain[] = [];
  bars(grain: RevenueGrain): Promise<RevenueBarsView> {
    this.asked.push(grain);
    return Promise.resolve({
      grain,
      bars: [
        {
          from: '2026-12-01',
          to: '2026-12-01',
          orders: 2,
          revenueHtCents: 1_000,
          byClienteleHtCents: { pro: 700, public: 300, unknown: 0 },
        },
      ],
    });
  }
}

describe('RevenueBarsCard', () => {
  it('ouvre sur les jours, total seul, puis montre le B2B et le B2C à côté', async () => {
    const api = new FakeApi();
    TestBed.configureTestingModule({
      imports: [RevenueBarsCard],
      providers: [{ provide: RevenueService, useValue: api }],
    });
    TestBed.overrideComponent(RevenueBarsCard, {
      remove: { imports: [Chart] },
      add: { imports: [ChartStub] },
    });
    const fixture = TestBed.createComponent(RevenueBarsCard);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const series = () => host.querySelector('app-chart')?.textContent;

    expect(api.asked).toEqual(['day']);
    expect(series()).toBe('Total');

    host.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
    await fixture.whenStable();
    expect(series()).toBe('Total, B2B, B2C');

    [...host.querySelectorAll<HTMLElement>('fold-view-toggle button')]
      .find((button) => button.textContent?.includes('Mois'))
      ?.click();
    await fixture.whenStable();
    expect(api.asked).toEqual(['day', 'month']);
  });
});
