import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopShopSalesView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { settled } from '../../__tests__/settled';
import { SALES } from '../__tests__/sales-fixture';
import { ShopSalesService } from '../data/shop-sales.service';
import { ShopSalePage } from './shop-sale-page';

async function render(one: () => Promise<FolieShopShopSalesView>) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: ShopSalesService, useValue: { one } }],
  });
  const fixture = TestBed.createComponent(ShopSalePage);
  fixture.componentRef.setInput('id', 'sal_1');
  await settled(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('ShopSalePage', () => {
  it('montre ce qui dépasse le stock comme un écart ouvert, et les promesses relâchées', async () => {
    const root = await render(async () => ({ ...SALES, releasedHolders: ['TR-2020-7'] }));
    expect(root.querySelector('[data-missing]')?.textContent).toContain('1 pièce');
    expect(root.querySelector('[data-missing] a')?.getAttribute('href')).toBe(
      '/folie-shop/stock/ecarts',
    );
    expect(root.querySelector('[data-released]')?.textContent).toContain('TR-2020-7');
  });

  it('tout est sorti : aucun écart ; un échec se dit', async () => {
    const root = await render(async () => ({
      ...SALES,
      lines: SALES.lines.map((line) => ({ ...line, posted: 3, missing: 0 })),
    }));
    expect(root.querySelector('[data-missing]')).toBeNull();
    TestBed.resetTestingModule();
    const failed = await render(() => Promise.reject(new Error('réseau')));
    expect(failed.textContent).toContain('Impossible de charger ces ventes');
  });
});
