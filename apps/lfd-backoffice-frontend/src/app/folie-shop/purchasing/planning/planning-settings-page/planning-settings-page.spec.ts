import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopDirectoryCategoryView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { panelsDouble } from '../../../stock/receiving/__tests__/receipt-fixture';
import { MUGS } from '../../__tests__/directory-fixture';
import { grant, READ, WRITE } from '../../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import { PlanningService } from '../data/planning.service';
import { PlanningSettingsPage } from './planning-settings-page';

const CAPS = {
  categoryId: 'cat_caps',
  categoryName: { fr: 'Casquettes' },
  coverageWeeks: 8,
  sizeCurve: [{ sizeCode: 'M', weight: 2 }],
};

async function render(
  granted: readonly StaffPermission[] = WRITE,
  categories: () => Promise<readonly FolieShopDirectoryCategoryView[]> = async () => [MUGS],
) {
  const settings = vi.fn(async () => [CAPS]);
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      panels.provider,
      { provide: PlanningService, useValue: { settings } },
      { provide: PurchasingReferencesService, useValue: { categories } },
    ],
  });
  const fixture = TestBed.createComponent(PlanningSettingsPage);
  await settled(fixture);
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    settings,
    open: panels.open,
  };
}

describe('PlanningSettingsPage', () => {
  it('montre aussi les catégories pas encore réglées', async () => {
    const { page, root } = await render();
    expect(page.rows().map(({ name }) => name)).toEqual(['Mugs', 'Casquettes']);
    expect(root.textContent).toContain('Pas réglée');
    expect(root.textContent).toContain('8 semaines');
    expect(root.textContent).toContain('M × 2');
  });

  it('règle une couverture, puis relit', async () => {
    const { page, open, settings } = await render();
    const [mugs] = page.rows();
    if (mugs !== undefined) {
      await page.editCoverage(mugs);
    }
    expect(open.mock.calls[0]?.[1].data).toEqual({
      categoryId: 'cat_mugs',
      name: 'Mugs',
      weeks: null,
    });
    expect(settings).toHaveBeenCalledTimes(2);
  });

  it('une liste illisible se dit, et les réglages posés restent', async () => {
    const { page, root } = await render(WRITE, () => Promise.reject(new Error('réseau')));
    expect(page.rows()).toHaveLength(1);
    expect(root.querySelector('[data-categories-failed]')).not.toBeNull();
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render(READ);
    expect(root.querySelector('[data-edit-coverage], [data-edit-curve]')).toBeNull();
  });
});
