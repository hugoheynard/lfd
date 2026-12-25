import { TestBed } from '@angular/core/testing';
import type { ProductSalesRow, ProductSalesView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { ProductRankingCard } from './product-ranking-card';

function row(sku: string, name: string, familyId: string | null, cents: number): ProductSalesRow {
  return {
    sku,
    name,
    familyId,
    familyName: familyId === null ? 'Hors catalogue' : 'Viennoiseries',
    orders: 1,
    pieces: 1,
    weightGrams: 0,
    revenueHtCents: cents,
    previous: { orders: 0, pieces: 0, weightGrams: 0, revenueHtCents: 0 },
    clients: 1,
    returningClients: 0,
    topClientHtCents: cents,
    firstSale: true,
  };
}

const PERIOD = { from: '2026-12-01', to: '2026-12-18', linesHtCents: 10_000, goodsHtCents: 10_000 };
const VIEW: ProductSalesView = {
  period: 'month',
  current: PERIOD,
  previous: PERIOD,
  products: [row('VIE-1', 'Croissant pâtissier', 'f', 7_500), row('OLD-1', 'Brioche', null, 2_500)],
  families: [
    {
      familyId: 'f',
      name: 'Viennoiseries',
      products: 1,
      revenueHtCents: 7_500,
      previousRevenueHtCents: 0,
    },
    {
      familyId: null,
      name: 'Hors catalogue',
      products: 1,
      revenueHtCents: 2_500,
      previousRevenueHtCents: 0,
    },
  ],
};

function render() {
  const fixture = TestBed.createComponent(ProductRankingCard);
  fixture.componentRef.setInput('view', VIEW);
  fixture.detectChanges();
  const card = fixture.componentInstance;
  return { fixture, card, skus: () => card['rows']().map((shown) => shown.sku) };
}

describe('Le classement des produits', () => {
  it('cherche sans accent ni casse, dans le nom ou la référence', () => {
    const { card, skus } = render();
    card['query'].set('PATISSIER croi');
    expect(skus()).toEqual(['VIE-1']);
    card['query'].set('old-1');
    expect(skus()).toEqual(['OLD-1']);
    card['query'].set('tarte');
    expect(skus()).toEqual([]);
    expect(card['empty']().title).toContain('ne correspond');
  });

  it('filtre une famille, hors catalogue compris, sans changer la part du total', () => {
    const { card, skus } = render();
    card['family'].set('hors-catalogue');
    expect(skus()).toEqual(['OLD-1']);
    expect(card['rows']()[0]?.share).toBe('25 %');
  });

  it('un clic ouvre le produit', () => {
    const { fixture, card } = render();
    const picked: string[] = [];
    card.picked.subscribe((sku) => picked.push(sku));
    const host: HTMLElement = fixture.nativeElement;
    host.querySelector<HTMLElement>('tbody tr')?.click();
    expect(picked).toEqual(['VIE-1']);
  });
});
