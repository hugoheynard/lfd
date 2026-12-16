import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PlanningService } from '../data/planning.service';
import { CoveragePanel } from './coverage-panel';

async function render(weeks: number | null) {
  const setCoverage = vi.fn(async () => undefined);
  const withdrawCoverage = vi.fn(async () => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: PlanningService, useValue: { setCoverage, withdrawCoverage } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(CoveragePanel);
  fixture.componentRef.setInput('data', { categoryId: 'cat_mugs', name: 'Mugs', weeks });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { panel: fixture.componentInstance, root, setCoverage, withdrawCoverage, close };
}

describe('CoveragePanel', () => {
  it('pose la couverture d’une catégorie qui n’en avait pas', async () => {
    const { panel, root, setCoverage, close } = await render(null);
    expect(root.querySelector('[data-withdraw]')).toBeNull();
    await panel.submit();
    expect(setCoverage).not.toHaveBeenCalled();
    panel.weeks.set(8);
    await panel.submit();
    expect(setCoverage).toHaveBeenCalledWith('cat_mugs', 8);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('la retire', async () => {
    const { panel, withdrawCoverage } = await render(8);
    await panel.withdraw();
    expect(withdrawCoverage).toHaveBeenCalledWith('cat_mugs');
  });
});
