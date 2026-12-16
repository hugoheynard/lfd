import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopPlannedProductView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { PLANNED } from '../__tests__/planning-fixture';
import { SeasonsService } from '../data/seasons.service';
import { SalesPlanCard } from './sales-plan-card';

async function render(products: readonly FolieShopPlannedProductView[]) {
  const salesPlan = vi.fn(async () => ({ seasonId: 'sea_1', code: 'PE27', products }));
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: SeasonsService, useValue: { salesPlan } }],
  });
  const fixture = TestBed.createComponent(SalesPlanCard);
  fixture.componentRef.setInput('seasonId', 'sea_1');
  await settled(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('SalesPlanCard', () => {
  it('additionne les tailles, et dit celles que la courbe ignore', async () => {
    const { root } = await render([PLANNED]);
    expect(root.textContent).toContain('260');
    expect(root.querySelector('[data-sizes-without-weight]')?.textContent).toContain('XL');
  });

  it('ouvert, dit d’où viennent les chiffres', async () => {
    const { fixture, root } = await render([PLANNED]);
    root.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click();
    await settled(fixture);
    expect(root.textContent).toContain('S × 1, M × 2');
    expect(root.textContent).toContain('240 pièces en moyenne');
    expect(root.textContent).toContain('FS-A-M');
  });

  it('dit ce qui manque et mène au réglage, sans montrer de total', async () => {
    const { root } = await render([
      { ...PLANNED, curve: null, sizesWithoutWeight: ['S', 'M'], missing: 'size_curve', lines: [] },
    ]);
    expect(root.querySelector('[data-missing]')?.textContent).toContain('courbe de tailles');
    expect(root.querySelector('a')?.getAttribute('href')).toBe('/folie-shop/achats/reglages');
    expect(root.textContent).not.toContain('260');
  });
});
