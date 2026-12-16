import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { vocabulariesView } from '../../../__tests__/vocabularies-fixture';
import { VocabulariesService } from '../../../data/vocabularies.service';
import { settled } from '../../../stock/__tests__/settled';
import { panelsDouble } from '../../../stock/receiving/__tests__/receipt-fixture';
import { grant, READ, WRITE } from '../../__tests__/purchasing-fixture';
import { WRITE_CATALOGUE } from '../__tests__/planning-fixture';
import { PlanningService } from '../data/planning.service';
import { PlanningSettingsPage } from './planning-settings-page';

const CAPS = {
  categoryId: 'cat_caps',
  categoryName: { fr: 'Casquettes' },
  coverageWeeks: 8,
  sizeCurve: [{ sizeCode: 'M', weight: 2 }],
};

async function render(granted: readonly StaffPermission[] = WRITE_CATALOGUE) {
  const settings = vi.fn(async () => [CAPS]);
  const read = vi.fn(async () => vocabulariesView());
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      panels.provider,
      { provide: PlanningService, useValue: { settings } },
      { provide: VocabulariesService, useValue: { read } },
    ],
  });
  const fixture = TestBed.createComponent(PlanningSettingsPage);
  await settled(fixture);
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    settings,
    read,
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

  it('sans le droit du catalogue, dit que des catégories manquent', async () => {
    const { page, root, read } = await render(WRITE);
    expect(read).not.toHaveBeenCalled();
    expect(page.rows()).toHaveLength(1);
    expect(root.querySelector('[data-no-catalogue]')).not.toBeNull();
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render(READ);
    expect(root.querySelector('[data-edit-coverage], [data-edit-curve]')).toBeNull();
  });
});
