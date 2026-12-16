import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopUndeterminedArticleView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldPaginatorComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName } from '../../../stock/data/article-name';
import { PAGER_LABELS } from '../../../stock/value/paged-section/paged-section';
import { CoveragePanel, type CoveragePanelData } from '../coverage-panel/coverage-panel';
import { forecastGapsLabel } from '../data/planning-words';

type Article = FolieShopUndeterminedArticleView;

const PAGE_SIZE = 50;

const COLUMNS: readonly FoldTableColumn<Article>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'missing', label: 'Ce qui manque', value: (row) => forecastGapsLabel(row.missing) },
];

/**
 * **Les articles dont on ne peut pas dire le besoin** (`plan-stock.md`,
 * § 10.3) : pas encore vendus, ou d'une catégorie sans couverture voulue, qui
 * se règle d'ici. Aucun appel : la page a tout lu ; les pages se tournent ici.
 */
@Component({
  selector: 'app-undetermined-articles-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldPaginatorComponent,
    RouterLink,
  ],
  templateUrl: './undetermined-articles-card.html',
  styleUrl: './undetermined-articles-card.scss',
})
export class UndeterminedArticlesCard {
  private readonly panels = inject(FoldPanelHostService);

  readonly articles = input.required<readonly Article[]>();
  readonly editable = input(false);
  /** Une couverture est réglée : les propositions sont à relire. */
  readonly changed = output();

  /** Une autre liste repart de sa première page. */
  readonly page = linkedSignal({ source: this.articles, computation: () => 1 });

  protected readonly pageSize = PAGE_SIZE;
  protected readonly labels = PAGER_LABELS;
  protected readonly rowKey = (row: Article): string => row.sku;
  protected readonly shown = computed(() =>
    this.articles().slice((this.page() - 1) * PAGE_SIZE, this.page() * PAGE_SIZE),
  );
  protected readonly uncovered = computed(
    () => this.articles().filter(({ missing }) => missing.includes('coverage')).length,
  );
  protected readonly columns = computed<readonly FoldTableColumn<Article>[]>(() =>
    this.editable() && this.uncovered() > 0
      ? [...COLUMNS, { key: 'actions', label: 'Actions' }]
      : COLUMNS,
  );
  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected readonly lacksCoverage = (row: Article): boolean => row.missing.includes('coverage');

  async cover({ categoryId, article, sku }: Article): Promise<void> {
    const name = `Toute la catégorie de « ${article?.productName.fr ?? sku} »`;
    const done = await this.panels.open<CoveragePanelData, true>(CoveragePanel, {
      data: { categoryId, name, weeks: null },
    }).closed;
    if (done === true) {
      this.changed.emit();
    }
  }
}
