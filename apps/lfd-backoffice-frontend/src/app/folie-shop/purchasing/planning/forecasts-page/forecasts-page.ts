import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopArticleForecastView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName } from '../../../stock/data/article-name';
import { PagedReading } from '../../../stock/value/data/paged-reading';
import { PagedSection } from '../../../stock/value/paged-section/paged-section';
import { PurchasingTabs } from '../../purchasing-tabs/purchasing-tabs';
import { CategoryField } from '../category-field/category-field';
import { CatalogueChoices } from '../data/catalogue-choices';
import { PlanningService } from '../data/planning.service';
import { velocityLabel, weeksLabel } from '../data/planning-words';
import { LocationForecasts } from '../location-forecasts/location-forecasts';

type Article = FolieShopArticleForecastView;

/** « Boutique Val : 3,5 semaines » ; un lieu sans chiffre ne se montre pas ici. */
function coverageLabel({ locations }: Article): string {
  const known = locations.flatMap(({ locationName, coverageWeeks }) =>
    coverageWeeks === null ? [] : [`${locationName} : ${weeksLabel(coverageWeeks)}`],
  );
  return known.length === 0 ? '—' : known.join(' ; ');
}

const COLUMNS: readonly FoldTableColumn<Article>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  {
    key: 'velocity',
    label: 'Pièces vendues par semaine',
    numeric: true,
    value: (row) => velocityLabel(row.piecesPerWeek),
  },
  { key: 'coverage', label: 'Le stock tient encore', value: coverageLabel },
  { key: 'reliability', label: 'Peut-on s’y fier ?', value: (row) => row.reliability.note },
];

/**
 * **Les prévisions de vente** (`documentation/folie-shop/plan-stock.md`,
 * § 10.3) : à quelle vitesse un article se vend, combien de temps son stock
 * tient, et sur combien de semaines ce chiffre repose. Sans historique, aucun
 * chiffre : l'écran le dit, il n'en invente pas.
 *
 * À l'ouverture : **2 appels** au plus (la première page, et les catégories
 * sous leur droit), 1 par page ou par catégorie choisie.
 */
@Component({
  selector: 'app-forecasts-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CategoryField,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldPageLayoutComponent,
    LocationForecasts,
    PagedSection,
    PurchasingTabs,
    RouterLink,
  ],
  templateUrl: './forecasts-page.html',
  styleUrl: './forecasts-page.scss',
})
export class ForecastsPage {
  private readonly api = inject(PlanningService);
  protected readonly choices = new CatalogueChoices();

  /** Le filtre — public pour que la spec joue le geste sans le DOM de fold. */
  readonly categoryId = signal<string | null>(null);

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: Article): string => row.sku;
  protected readonly reading = new PagedReading(async (page) => {
    const view = await this.api.forecasts(this.categoryId(), page);
    return { ...view, count: view.total };
  });
  protected readonly articles = computed(() => this.reading.value()?.articles ?? []);
  protected readonly truncated = computed(() => this.reading.value()?.truncated ?? false);
  /** Aucun article de la page n'a encore de vitesse : c'est normal au début. */
  protected readonly nothingObserved = computed(() =>
    this.articles().every(({ piecesPerWeek }) => piecesPerWeek === null),
  );

  constructor() {
    void this.choices.load();
    effect(() => {
      this.categoryId();
      untracked(() => void this.reading.restart());
    });
  }

  /** Typage du gabarit : `let-row` d'un tiroir fold n'est pas typé. */
  protected articleOf(row: Article): Article {
    return row;
  }
}
