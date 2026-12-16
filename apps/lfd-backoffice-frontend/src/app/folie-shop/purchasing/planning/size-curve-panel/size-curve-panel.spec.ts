import { TestBed } from '@angular/core/testing';
import type { FolieShopSizeWeight } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PlanningService } from '../data/planning.service';
import { SizeCurvePanel } from './size-curve-panel';

const CHART = {
  id: 'chart_1',
  name: { fr: 'Adulte' },
  status: 'active',
  sizes: [
    { id: 's', code: 'S', label: null, retired: false, measurements: [] },
    { id: 'm', code: 'M', label: null, retired: false, measurements: [] },
    { id: 'xs', code: 'XS', label: null, retired: true, measurements: [] },
  ],
} as const;

async function render(weights: readonly FolieShopSizeWeight[] | null) {
  const setSizeCurve = vi.fn(async () => undefined);
  const withdrawSizeCurve = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: PlanningService, useValue: { setSizeCurve, withdrawSizeCurve } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(SizeCurvePanel);
  const data = { categoryId: 'cat_mugs', name: 'Mugs', weights, sizeCharts: [CHART] };
  fixture.componentRef.setInput('data', data);
  await fixture.whenStable();
  return { panel: fixture.componentInstance, setSizeCurve, withdrawSizeCurve, close };
}

describe('SizeCurvePanel', () => {
  it('part d’une grille en gardant les parts saisies, sans les tailles retirées', async () => {
    const { panel } = await render([{ sizeCode: 'M', weight: 2 }]);
    panel.startFrom('chart_1');
    expect(panel.sizes().map(({ sizeCode, weight }) => [sizeCode, weight])).toEqual([
      ['S', null],
      ['M', 2],
    ]);
  });

  it('n’envoie pas une taille sans part, et refuse une part sans taille', async () => {
    const { panel, setSizeCurve, close } = await render(null);
    panel.startFrom('chart_1');
    expect(panel.canSubmit()).toBe(false);
    panel.edit(0, { weight: 1 });
    panel.add();
    panel.edit(2, { weight: 3 });
    expect(panel.canSubmit()).toBe(false);
    panel.remove(2);
    await panel.submit();
    expect(setSizeCurve).toHaveBeenCalledWith('cat_mugs', [{ sizeCode: 'S', weight: 1 }]);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('se retire', async () => {
    const { panel, withdrawSizeCurve } = await render([{ sizeCode: 'M', weight: 2 }]);
    await panel.withdraw();
    expect(withdrawSizeCurve).toHaveBeenCalledWith('cat_mugs');
  });
});
