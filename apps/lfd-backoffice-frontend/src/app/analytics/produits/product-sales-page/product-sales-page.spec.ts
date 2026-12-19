import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ProductSalesView, RevenuePeriodKey } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { DormantProductsCard } from '../dormant-products-card/dormant-products-card';
import { ProductSalesService } from '../product-sales.service';
import { ProductSalesPage } from './product-sales-page';

/** La liste « qui dort » a sa propre lecture, et sa propre suite. */
@Component({ selector: 'app-dormant-products-card', template: '' })
class DormantStub {}

const NOTHING = { orders: 0, pieces: 0, weightGrams: 0, revenueHtCents: 0 };

function viewOf(period: RevenuePeriodKey): ProductSalesView {
  return {
    period,
    current: { from: '2026-12-01', to: '2026-12-18', linesHtCents: 15_000, goodsHtCents: 13_500 },
    previous: { from: '2026-11-01', to: '2026-11-18', linesHtCents: 10_000, goodsHtCents: 10_000 },
    products: [
      {
        sku: 'CROI-01',
        name: 'Croissant',
        familyId: 'f-vien',
        familyName: 'Viennoiseries',
        orders: 3,
        pieces: 12,
        weightGrams: 0,
        revenueHtCents: 12_000,
        previous: { ...NOTHING, orders: 2, pieces: 8, revenueHtCents: 8_000 },
      },
      {
        sku: 'CAFE-01',
        name: 'Café en grains',
        familyId: null,
        familyName: 'Hors catalogue',
        orders: 1,
        pieces: 2,
        weightGrams: 3_400,
        revenueHtCents: 3_000,
        previous: NOTHING,
      },
    ],
    families: [
      {
        familyId: 'f-vien',
        name: 'Viennoiseries',
        products: 1,
        revenueHtCents: 12_000,
        previousRevenueHtCents: 8_000,
      },
      {
        familyId: null,
        name: 'Hors catalogue',
        products: 1,
        revenueHtCents: 3_000,
        previousRevenueHtCents: 0,
      },
    ],
  };
}

class FakeApi {
  readonly asked: RevenuePeriodKey[] = [];
  readonly months: (string | null)[] = [];
  failing = false;
  read(period: RevenuePeriodKey, month: string | null = null): Promise<ProductSalesView> {
    this.asked.push(period);
    this.months.push(month);
    return this.failing ? Promise.reject(new Error('panne')) : Promise.resolve(viewOf(period));
  }
}

class FakePanels {
  readonly opened: unknown[] = [];
  open(_component: unknown, config: unknown): void {
    this.opened.push(config);
  }
}

async function render(api: FakeApi, panels = new FakePanels()) {
  TestBed.configureTestingModule({
    imports: [ProductSalesPage],
    providers: [
      provideRouter([]),
      { provide: ProductSalesService, useValue: api },
      { provide: FoldPanelHostService, useValue: panels },
    ],
  });
  TestBed.overrideComponent(ProductSalesPage, {
    remove: { imports: [DormantProductsCard] },
    add: { imports: [DormantStub] },
  });
  const fixture = TestBed.createComponent(ProductSalesPage);
  await fixture.whenStable();
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, text: () => (host.textContent ?? '').replace(/\s+/gu, ' ') };
}

describe('ProductSalesPage', () => {
  it('classe les produits sur le mois en cours, unités à part', async () => {
    const api = new FakeApi();
    const { text } = await render(api);
    expect(api.asked).toEqual(['month']);
    expect(text()).toContain('Croissant');
    expect(text()).toContain('12 pièces');
    // Pièces et grammes côte à côte, jamais additionnés.
    expect(text()).toContain('2 pièces · 3,4 kg');
    expect(text()).toContain('+50 %');
    expect(text()).toContain('Hors catalogue');
  });

  it('dit sous le total ce qu’il ne compte pas, et l’écart avec le CA marchandises', async () => {
    const { host, text } = await render(new FakeApi());
    expect(host.querySelector('[data-lines-total]')?.textContent).toContain('150,00');
    expect(text()).toContain('avant remises de commande et livraison');
    const gap = (host.querySelector('[data-goods-gap]')?.textContent ?? '').replace(/\s+/gu, ' ');
    expect(gap).toContain('135,00');
    expect(gap).toContain('+15,00');
  });

  it('ouvre le panneau d’un produit sur la période de la page', async () => {
    const panels = new FakePanels();
    const { fixture, host } = await render(new FakeApi(), panels);
    const row = [...host.querySelectorAll<HTMLElement>('fold-data-table tbody tr')].find((tr) =>
      tr.textContent?.includes('Croissant'),
    );
    row?.click();
    fixture.detectChanges();
    expect(panels.opened).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({
          sku: 'CROI-01',
          period: 'month',
          month: null,
          span: 'du 01/12/2026 au 18/12/2026',
        }),
      }),
    ]);
  });

  it('remonte les mois', async () => {
    const api = new FakeApi();
    const { fixture, host, text } = await render(api);
    host.querySelector<HTMLButtonElement>('[data-month-previous] button')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.months).toEqual([null, '2026-11']);
    expect(text()).toContain('novembre 2026');
  });

  it('dit la panne au lieu d’un classement vide', async () => {
    const api = new FakeApi();
    api.failing = true;
    const { text } = await render(api);
    expect(text()).toContain('Impossible de charger les ventes par produit');
    expect(text()).not.toContain('Aucun produit vendu');
  });
});
