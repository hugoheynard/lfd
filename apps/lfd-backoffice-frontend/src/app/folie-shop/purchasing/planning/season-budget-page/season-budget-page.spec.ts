import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  FolieShopListedStatus,
  FolieShopSeasonSummaryView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { panelsDouble } from '../../../stock/receiving/__tests__/receipt-fixture';
import { grant } from '../../__tests__/purchasing-fixture';
import { BUDGET, READ_VALUE, SEASON_ROW, WRITE_VALUE } from '../__tests__/planning-fixture';
import { SeasonBudgetsService } from '../data/season-budgets.service';
import { SeasonsService } from '../data/seasons.service';
import { SeasonBudgetPage } from './season-budget-page';

const OLD: FolieShopSeasonSummaryView = {
  ...SEASON_ROW,
  id: 'sea_0',
  code: 'AH26',
  status: 'archived',
};

async function render(
  granted: readonly StaffPermission[] = WRITE_VALUE,
  saison?: string,
  active: readonly FolieShopSeasonSummaryView[] = [SEASON_ROW],
) {
  TestBed.resetTestingModule();
  const one = vi.fn(async () => BUDGET);
  const panels = panelsDouble(true);
  const list = async (status: FolieShopListedStatus) => (status === 'active' ? active : [OLD]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      panels.provider,
      { provide: SeasonBudgetsService, useValue: { one } },
      { provide: SeasonsService, useValue: { list } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SeasonBudgetPage);
  fixture.componentRef.setInput('saison', saison);
  await settled(fixture);
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    one,
    open: panels.open,
    navigate,
  };
}

describe('SeasonBudgetPage', () => {
  it('montre le dépassement, les montants sans taux et « sans catégorie »', async () => {
    const { root } = await render();
    expect(root.textContent).toContain('Le budget est dépassé.');
    expect(root.textContent).toContain('Les montants en JPY ne sont pas comptés');
    expect(root.textContent).toContain('Sans catégorie');
    // « Sans catégorie » n'a pas de budget à régler.
    expect(root.querySelectorAll('[data-edit-budget]')).toHaveLength(1);
  });

  it('règle une catégorie, puis relit', async () => {
    const { page, open, one } = await render();
    const line = BUDGET.categories[0] ?? null;
    await page.edit(line);
    expect(open.mock.calls[0]?.[1].data).toEqual({ budget: BUDGET, line });
    expect(one).toHaveBeenCalledTimes(2);
  });

  it('lit la saison de l’adresse, et n’y écrit rien si elle est archivée', async () => {
    const { root, one } = await render(WRITE_VALUE, 'sea_0');
    expect(one).toHaveBeenCalledWith('sea_0');
    expect(root.querySelector('[data-add-budget], [data-edit-budget], [data-add-rate]')).toBeNull();
  });

  it('en lecture seule, les montants sans aucun geste', async () => {
    const { root } = await render(READ_VALUE);
    expect(root.querySelector('[data-totals]')).not.toBeNull();
    expect(root.querySelector('[data-add-budget], [data-edit-budget]')).toBeNull();
  });

  it('la saison choisie va dans l’adresse', async () => {
    const { page, navigate } = await render();
    await page.choose('sea_0');
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/achats/budget'], {
      queryParams: { saison: 'sea_0' },
    });
  });
});
