import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { RevenuePeriodKey, RevenueReportView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { RevenueBarsCard } from '../revenue-bars-card/revenue-bars-card';
import { Chart, type ChartOption } from '../../../shared/chart/chart';
import { BasketView } from '../panier/basket-view/basket-view';
import { RevenuePaymentModesCard } from '../revenue-payment-modes-card/revenue-payment-modes-card';
import { RevenueService } from '../revenue.service';
import { RevenueShareCard } from '../revenue-share-card/revenue-share-card';
import { RevenuePage } from './revenue-page';

const NO_DELIVERY = {
  orders: 0,
  revenueHtCents: 0,
  feesHtCents: 0,
  offeredOrders: 0,
  offeredClients: 0,
  offeredCompanies: 0,
  waivedHtCents: 0,
  waivedByThresholdHtCents: 0,
  waivedByPromotionHtCents: 0,
};

/** jsdom n'a pas de canvas : le graphe est doublé, son option est éprouvée à part. */
@Component({ selector: 'app-chart', template: '' })
class ChartStub {
  readonly option = input.required<ChartOption>();
  readonly height = input('');
}

/** La carte des barres a sa propre lecture, et sa propre suite. */
@Component({ selector: 'app-revenue-bars-card', template: '' })
class BarsStub {}

/** Les modes de paiement aussi. */
@Component({ selector: 'app-revenue-payment-modes-card', template: '' })
class PaymentModesStub {
  readonly period = input.required<RevenuePeriodKey>();
  readonly month = input<string | null>(null);
}

/** Le panier moyen déplié a ses propres lectures, et sa propre suite. */
@Component({ selector: 'app-basket-view', template: '' })
class BasketStub {
  readonly period = input.required<RevenuePeriodKey>();
  readonly month = input<string | null>(null);
}

function reportOf(period: RevenuePeriodKey): RevenueReportView {
  return {
    period,
    current: {
      from: '2026-12-01',
      to: '2026-12-01',
      orders: 2,
      revenueHtCents: 15_000,
      revenueTtcCents: 15_825,
      averageBasketHtCents: 7_500,
      days: [{ day: '2026-12-01', revenueHtCents: 15_000, cumulativeHtCents: 15_000 }],
    },
    previous: {
      from: '2026-11-01',
      to: '2026-11-01',
      orders: 1,
      revenueHtCents: 10_000,
      revenueTtcCents: 10_550,
      averageBasketHtCents: 10_000,
      days: [{ day: '2026-11-01', revenueHtCents: 10_000, cumulativeHtCents: 10_000 }],
    },
    byClientele: [
      { key: 'pro', orders: 2, revenueHtCents: 15_000, previousRevenueHtCents: 10_000 },
      { key: 'public', orders: 0, revenueHtCents: 0, previousRevenueHtCents: 0 },
    ],
    byFulfillment: [],
    activityRevenueHtCents: 12_000,
    byActivity: [
      {
        key: 'f-resto',
        label: 'Restauration',
        orders: 1,
        revenueHtCents: 9_000,
        previousRevenueHtCents: 6_000,
      },
      {
        key: 'other',
        label: 'Autre activité',
        orders: 1,
        revenueHtCents: 3_000,
        previousRevenueHtCents: 0,
      },
      {
        key: 'unknown',
        label: 'Activité non renseignée',
        orders: 0,
        revenueHtCents: 0,
        previousRevenueHtCents: 0,
      },
    ],
    deliveryFees: { current: NO_DELIVERY, previous: NO_DELIVERY },
    topClients: [
      {
        clientKey: 'company:a',
        kind: 'company',
        companyId: 'a',
        name: 'Hôtel des Cimes',
        orders: 2,
        revenueHtCents: 15_000,
      },
    ],
  };
}

class FakeApi {
  readonly asked: RevenuePeriodKey[] = [];
  readonly months: (string | null)[] = [];
  failing = false;
  read(period: RevenuePeriodKey, month: string | null = null): Promise<RevenueReportView> {
    this.asked.push(period);
    this.months.push(month);
    return this.failing ? Promise.reject(new Error('panne')) : Promise.resolve(reportOf(period));
  }
}

async function render(api: FakeApi) {
  TestBed.configureTestingModule({
    imports: [RevenuePage],
    providers: [provideRouter([]), { provide: RevenueService, useValue: api }],
  });
  TestBed.overrideComponent(RevenuePage, {
    remove: { imports: [BasketView, Chart, RevenueBarsCard, RevenuePaymentModesCard] },
    add: { imports: [BasketStub, ChartStub, BarsStub, PaymentModesStub] },
  });
  TestBed.overrideComponent(RevenueShareCard, {
    remove: { imports: [Chart] },
    add: { imports: [ChartStub] },
  });
  const fixture = TestBed.createComponent(RevenuePage);
  await fixture.whenStable();
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, text: () => (host.textContent ?? '').replace(/\s+/gu, ' ') };
}

describe('RevenuePage', () => {
  it('ouvre sur le mois en cours, comparé, et lie une société à sa fiche', async () => {
    const api = new FakeApi();
    const { host, text } = await render(api);
    expect(api.asked).toEqual(['month']);
    expect(text()).toContain('150,00 €');
    expect(text()).toContain('+50 %');
    expect(text()).toContain('CA HT cumulé du 01/12/2026 au 01/12/2026');
    expect(host.querySelector('a[href="/comptes-clients/a"]')?.textContent).toContain(
      'Hôtel des Cimes',
    );
  });

  it('« Voir plus » déplie le panier moyen sous les chiffres, et rien d’autre', async () => {
    const { fixture, host, text } = await render(new FakeApi());
    const toggle = () => host.querySelector('[data-basket-toggle]');
    expect(toggle()?.textContent).toContain('Voir plus');
    expect(toggle()?.getAttribute('href')).toContain('vue=panier');
    expect(host.querySelector('app-basket-view')).toBeNull();

    fixture.componentRef.setInput('vue', 'panier');
    await fixture.whenStable();
    expect(host.querySelector('app-basket-view')).not.toBeNull();
    expect(host.querySelector('app-revenue-bars-card')).toBeNull();
    expect(text()).toContain('Chiffre d’affaires HT');
    expect(toggle()?.textContent).toContain('Revenir au chiffre d’affaires');
    expect(toggle()?.getAttribute('href')).not.toContain('vue=');
  });

  it('garde les cartes en place quand la période change', async () => {
    const api = new FakeApi();
    const { fixture, host } = await render(api);
    const bars = host.querySelector('app-revenue-bars-card');
    [...host.querySelectorAll<HTMLElement>('fold-view-toggle button')]
      .find((button) => button.textContent?.includes('90 jours'))
      ?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(api.asked).toEqual(['month', '90']);
    expect(bars).not.toBeNull();
    expect(host.querySelector('app-revenue-bars-card')).toBe(bars);
  });

  it('ventile le CA pro par activité, en parts du CA pro et non du total', async () => {
    const { host } = await render(new FakeApi());
    const card = [...host.querySelectorAll('app-revenue-share-card')].find((element) =>
      element.textContent?.includes('Par activité'),
    );
    const text = (card?.textContent ?? '').replace(/\s+/gu, ' ');
    expect(text).toContain('Clients pros, d’après le code NAF de leur société');
    expect(text).toContain('% du CA pro');
    expect(text).toContain('Restauration');
    // 90 € sur 120 € de CA pro : 75 %, et non 60 % des 150 € du total.
    expect(text).toContain('75 %');
    expect(text).toContain('Activité non renseignée');
  });

  it('dit la panne au lieu de montrer un CA à zéro', async () => {
    const api = new FakeApi();
    api.failing = true;
    const { text } = await render(api);
    expect(text()).toContain('Impossible de charger le chiffre d’affaires');
    expect(text()).not.toContain('0,00 €');
  });

  it('remonte les mois, puis revient au mois en cours', async () => {
    const api = new FakeApi();
    const { fixture, host, text } = await render(api);
    const next = () => host.querySelector<HTMLButtonElement>('[data-month-next] button');
    const click = async (selector: string) => {
      host.querySelector<HTMLButtonElement>(`${selector} button`)?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    expect(text()).toContain('décembre 2026');
    expect(next()?.disabled).toBe(true);

    await click('[data-month-previous]');
    await click('[data-month-previous]');
    expect(api.months).toEqual([null, '2026-11', '2026-10']);
    expect(text()).toContain('octobre 2026');
    expect(next()?.disabled).toBe(false);

    await click('[data-month-next]');
    await click('[data-month-next]');
    expect(api.months).toEqual([null, '2026-11', '2026-10', '2026-11', null]);
    expect(next()?.disabled).toBe(true);
  });
});
