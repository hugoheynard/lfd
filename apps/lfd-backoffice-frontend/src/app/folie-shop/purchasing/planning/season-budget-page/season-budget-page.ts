import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type {
  FolieShopSeasonBudgetLineView,
  FolieShopSeasonBudgetView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowNoteDirective,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldIconComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { centsLabel } from '../../../stock/data/stock-euros';
import { PurchasingTabs } from '../../purchasing-tabs/purchasing-tabs';
import { knownName } from '../data/planning-words';
import { Reading } from '../data/reading';
import { SeasonBudgetsService } from '../data/season-budgets.service';
import { SeasonList } from '../data/season-list';
import { PlanRatesCard } from '../plan-rates-card/plan-rates-card';
import { ReadingSection } from '../reading-section/reading-section';
import {
  SeasonBudgetPanel,
  type SeasonBudgetPanelData,
} from '../season-budget-panel/season-budget-panel';
import { SeasonField } from '../season-field/season-field';

type Line = FolieShopSeasonBudgetLineView;

function lineName({ categoryId, categoryName }: Line): string {
  return categoryId === null ? 'Sans catégorie' : knownName(categoryName);
}

const COLUMNS: readonly FoldTableColumn<Line>[] = [
  { key: 'name', label: 'Catégorie', value: lineName },
  {
    key: 'budget',
    label: 'Budget',
    numeric: true,
    value: ({ budgetCents }) => (budgetCents === null ? 'Aucun' : centsLabel(budgetCents)),
  },
  {
    key: 'engaged',
    label: 'Commandé, pas encore reçu',
    numeric: true,
    value: (row) => centsLabel(row.engagedCents),
  },
  { key: 'received', label: 'Reçu', numeric: true, value: (row) => centsLabel(row.receivedCents) },
  {
    key: 'remaining',
    label: 'Reste',
    numeric: true,
    value: ({ remainingCents }) => (remainingCents === null ? '—' : centsLabel(remainingCents)),
  },
];

/**
 * **Le budget d'achat d'une saison** (`documentation/folie-shop/plan-stock.md`,
 * § 10.3 bis), par catégorie : budget, engagé, reçu, reste. La saison est dans
 * l'URL (`?saison=`). Que des montants : la route est sous
 * `folie_shop_stock_value`, et sous les achats pour la liste des saisons.
 *
 * À l'ouverture : **3 appels** (les saisons en service, les archivées, le
 * budget de la première), 1 par saison choisie et après chaque geste.
 */
@Component({
  selector: 'app-season-budget-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowNoteDirective,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldIconComponent,
    FoldPageLayoutComponent,
    PlanRatesCard,
    PurchasingTabs,
    ReadingSection,
    RouterLink,
    SeasonField,
  ],
  templateUrl: './season-budget-page.html',
  styleUrl: './season-budget-page.scss',
})
export class SeasonBudgetPage {
  private readonly api = inject(SeasonBudgetsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  /** Le paramètre `?saison=` de l'URL. */
  readonly saison = input<string>();

  protected readonly seasons = new SeasonList(['active', 'archived']);
  protected readonly season = computed(() => {
    const all = this.seasons.seasons();
    return all.find(({ id }) => id === this.saison()) ?? all[0] ?? null;
  });
  protected readonly seasonId = computed(() => this.season()?.id ?? null);
  protected readonly reading: Reading<FolieShopSeasonBudgetView> = new Reading(() =>
    this.api.one(this.seasonId() ?? ''),
  );
  protected readonly budget = this.reading.value;
  protected readonly editable = computed(
    () =>
      this.permissions.can('folie_shop_stock_value:write') && this.season()?.status === 'active',
  );
  protected readonly columns = computed<readonly FoldTableColumn<Line>[]>(() =>
    this.editable() ? [...COLUMNS, { key: 'actions', label: 'Actions' }] : COLUMNS,
  );
  protected readonly euros = centsLabel;
  protected readonly nameOf = lineName;
  protected readonly rowKey = (row: Line): string => row.categoryId ?? '';
  protected readonly hasNote = (row: Line): boolean => this.noteOf(row) !== null;

  constructor() {
    effect(() => {
      if (this.seasonId() !== null) {
        untracked(() => void this.reading.restart());
      }
    });
  }

  async choose(saison: string | null): Promise<void> {
    if (saison !== null && saison !== this.seasonId()) {
      await this.router.navigate(['/folie-shop/achats/budget'], { queryParams: { saison } });
    }
  }

  /** @param line la catégorie à régler ; `null` : en choisir une. */
  async edit(line: Line | null): Promise<void> {
    const budget = this.budget();
    if (budget === null) {
      return;
    }
    const done = await this.panels.open<SeasonBudgetPanelData, true>(SeasonBudgetPanel, {
      data: { budget, line },
    }).closed;
    if (done === true) {
      await this.reading.refresh();
    }
  }

  protected async reread(): Promise<void> {
    await this.reading.refresh();
  }

  /** Ce qu'il faut lire avec la ligne ; `null` : rien. */
  protected noteOf({ remainingCents, missingRates, categoryId }: Line): string | null {
    const notes = [
      remainingCents !== null && remainingCents < 0 ? 'Le budget est dépassé.' : '',
      missingRates.length > 0
        ? `Les montants en ${missingRates.join(', ')} ne sont pas comptés : il manque leur taux.`
        : '',
      categoryId === null
        ? 'Ces articles ne sont plus au catalogue : aucun budget ne les suit.'
        : '',
    ].filter((note) => note !== '');
    return notes.length === 0 ? null : notes.join(' ');
  }
}
