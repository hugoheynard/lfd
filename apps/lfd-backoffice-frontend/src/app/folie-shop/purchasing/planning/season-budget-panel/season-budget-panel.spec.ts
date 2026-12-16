import { TestBed } from '@angular/core/testing';
import type { FolieShopSeasonBudgetLineView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { MUGS } from '../../__tests__/directory-fixture';
import { grant } from '../../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import { BUDGET, WRITE_VALUE } from '../__tests__/planning-fixture';
import { SeasonBudgetsService } from '../data/season-budgets.service';
import { SeasonBudgetPanel } from './season-budget-panel';

async function render(line: FolieShopSeasonBudgetLineView | null) {
  const setBudget = vi.fn(async () => undefined);
  const read = vi.fn(async () => [MUGS]);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      grant(WRITE_VALUE),
      { provide: SeasonBudgetsService, useValue: { setBudget } },
      { provide: PurchasingReferencesService, useValue: { categories: read } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(SeasonBudgetPanel);
  fixture.componentRef.setInput('data', { budget: BUDGET, line });
  await settled(fixture);
  return { panel: fixture.componentInstance, setBudget, read, close };
}

describe('SeasonBudgetPanel', () => {
  it('envoie des centimes exacts, et refuse une saisie trop fine', async () => {
    const { panel, setBudget, read, close } = await render(BUDGET.categories[0] ?? null);
    expect(read).not.toHaveBeenCalled();
    expect(panel.amount()).toBe('1000,00');
    panel.amount.set('12 000,555');
    expect(panel.canSubmit()).toBe(false);
    panel.amount.set('12 000,55');
    await panel.submit();
    expect(setBudget).toHaveBeenCalledWith('sea_1', 'cat_mugs', 1_200_055);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('retirer n’est pas mettre à zéro', async () => {
    const { panel, setBudget } = await render(BUDGET.categories[0] ?? null);
    await panel.withdraw();
    expect(setBudget).toHaveBeenCalledWith('sea_1', 'cat_mugs', null);
  });

  it('en ajouter un demande d’abord la catégorie', async () => {
    const { panel, setBudget, read } = await render(null);
    expect(read).toHaveBeenCalledOnce();
    panel.amount.set('500');
    expect(panel.canSubmit()).toBe(false);
    panel.categoryId.set('cat_caps');
    await panel.submit();
    expect(setBudget).toHaveBeenCalledWith('sea_1', 'cat_caps', 50_000);
  });
});
