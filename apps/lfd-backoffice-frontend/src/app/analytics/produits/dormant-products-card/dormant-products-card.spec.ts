import { TestBed } from '@angular/core/testing';
import type { DormantProductsView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { ProductSalesService } from '../product-sales.service';
import { DormantProductsCard } from './dormant-products-card';

class FakeApi {
  readonly asked: number[] = [];
  failing = false;
  dormant(days: number): Promise<DormantProductsView> {
    this.asked.push(days);
    if (this.failing) {
      return Promise.reject(new Error('panne'));
    }
    return Promise.resolve({
      days,
      since: '2026-11-18',
      neverOrdered: [
        {
          sku: 'TART-01',
          name: 'Tarte au citron',
          familyName: 'Pâtisseries',
          receivedOn: '2026-12-17',
        },
      ],
      asleep: [
        {
          sku: 'BRIO-01',
          name: 'Brioche',
          familyName: 'Viennoiseries',
          receivedOn: '2026-01-10',
          lastOrderedOn: '2026-10-02',
        },
      ],
    });
  }
}

async function render(api: FakeApi) {
  TestBed.configureTestingModule({
    imports: [DormantProductsCard],
    providers: [{ provide: ProductSalesService, useValue: api }],
  });
  const fixture = TestBed.createComponent(DormantProductsCard);
  await fixture.whenStable();
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, text: () => (host.textContent ?? '').replace(/\s+/gu, ' ') };
}

describe('DormantProductsCard', () => {
  it('montre les jamais commandés avec leur arrivée, et les endormis avec leur dernière commande', async () => {
    const api = new FakeApi();
    const { text } = await render(api);
    expect(api.asked).toEqual([30]);
    expect(text()).toContain('Tarte au citron');
    expect(text()).toContain('17/12/2026');
    expect(text()).toContain('Brioche');
    expect(text()).toContain('02/10/2026');
    expect(text()).toContain('plus depuis 30 jours');
  });

  it('relit sur un autre seuil', async () => {
    const api = new FakeApi();
    const { fixture, host, text } = await render(api);
    [...host.querySelectorAll<HTMLElement>('fold-view-toggle button')]
      .find((button) => button.textContent?.includes('90 jours'))
      ?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.asked).toEqual([30, 90]);
    expect(text()).toContain('plus depuis 90 jours');
  });

  it('dit la panne au lieu de « tout a été commandé »', async () => {
    const api = new FakeApi();
    api.failing = true;
    const { text } = await render(api);
    expect(text()).toContain('Impossible de charger les produits endormis');
    expect(text()).not.toContain('Tous les produits servis ont été commandés');
  });
});
