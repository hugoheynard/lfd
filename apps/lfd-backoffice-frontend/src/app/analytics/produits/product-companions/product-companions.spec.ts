import { TestBed } from '@angular/core/testing';
import type { ProductCompanionsView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { ProductSalesService } from '../product-sales.service';
import { ProductCompanions } from './product-companions';

const VIEW: ProductCompanionsView = {
  sku: 'VIE-1',
  name: 'Croissant',
  period: '90',
  from: '2026-10-01',
  to: '2026-12-18',
  allOrders: 20,
  productOrders: 5,
  companions: [{ sku: 'PAI-1', name: 'Baguette', togetherOrders: 4, orders: 6 }],
};

async function render(answer: () => Promise<ProductCompanionsView>) {
  const companions = vi.fn(answer);
  TestBed.configureTestingModule({
    providers: [{ provide: ProductSalesService, useValue: { companions } }],
  });
  const fixture = TestBed.createComponent(ProductCompanions);
  fixture.componentRef.setInput('sku', 'VIE-1');
  fixture.componentRef.setInput('period', '90');
  fixture.componentRef.setInput('clientele', 'pro');
  await fixture.whenStable();
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { companions, text: (host.textContent ?? '').replace(/\s+/gu, ' ') };
}

describe('Achetés ensemble', () => {
  it('met la part avec le produit en face de la part habituelle, et dit sur combien de commandes', async () => {
    const { companions, text } = await render(() => Promise.resolve(VIEW));
    expect(companions).toHaveBeenCalledWith('VIE-1', '90', null, 'pro');
    expect(text).toContain('Sur 5 commandes avec ce produit.');
    expect(text).toContain('Baguette');
    expect(text).toContain('80 %');
    expect(text).toContain('30 %');
  });

  it('dit la panne', async () => {
    const { text } = await render(() => Promise.reject(new Error('panne')));
    expect(text).toContain('Impossible de charger les achats ensemble');
  });
});
