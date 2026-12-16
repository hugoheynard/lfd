import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopCategoryPlanningView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { PurchasingTabs } from '../../purchasing-tabs/purchasing-tabs';
import { CoveragePanel, type CoveragePanelData } from '../coverage-panel/coverage-panel';
import { CatalogueChoices } from '../data/catalogue-choices';
import { PlanningService } from '../data/planning.service';
import { curveLabel, knownName, weeksLabel } from '../data/planning-words';
import { Reading } from '../data/reading';
import { ReadingSection } from '../reading-section/reading-section';
import { SizeCurvePanel, type SizeCurvePanelData } from '../size-curve-panel/size-curve-panel';

/** Une catégorie et ses réglages ; `null` : pas réglé. */
interface Row {
  readonly id: string;
  readonly name: string;
  readonly coverageWeeks: number | null;
  readonly sizeCurve: FolieShopCategoryPlanningView['sizeCurve'];
}

const COLUMNS: readonly FoldTableColumn<Row>[] = [
  { key: 'name', label: 'Catégorie', value: (row) => row.name },
  {
    key: 'coverage',
    label: 'Couverture voulue',
    value: ({ coverageWeeks }) =>
      coverageWeeks === null ? 'Pas réglée' : weeksLabel(coverageWeeks),
  },
  {
    key: 'curve',
    label: 'Courbe de tailles',
    value: ({ sizeCurve }) => (sizeCurve === null ? 'Pas réglée' : curveLabel(sizeCurve)),
  },
];

/**
 * **Les réglages des prévisions** (`documentation/folie-shop/plan-stock.md`,
 * § 10.3, § 10.3 bis), par catégorie : la couverture voulue et la courbe de
 * tailles. Les délais sont sur la fiche du fournisseur.
 *
 * Le serveur ne rend que les catégories réglées : les autres viennent du
 * catalogue, sous son droit. À l'ouverture : **2 appels** au plus.
 */
@Component({
  selector: 'app-planning-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldPageLayoutComponent,
    PurchasingTabs,
    ReadingSection,
    RouterLink,
  ],
  templateUrl: './planning-settings-page.html',
  styleUrl: './planning-settings-page.scss',
})
export class PlanningSettingsPage {
  private readonly api = inject(PlanningService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly choices = new CatalogueChoices();

  protected readonly reading = new Reading(() => this.api.settings());
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));
  protected readonly columns = computed<readonly FoldTableColumn<Row>[]>(() =>
    this.canWrite() ? [...COLUMNS, { key: 'actions', label: 'Actions' }] : COLUMNS,
  );
  protected readonly rowKey = (row: Row): string => row.id;
  /** Les catégories du catalogue dans l'ordre du menu, puis celles qui n'y sont plus. */
  readonly rows = computed<readonly Row[]>(() => {
    const set = (this.reading.value() ?? []).map(
      ({ categoryId, categoryName, coverageWeeks, sizeCurve }) => ({
        ...{ id: categoryId, name: knownName(categoryName), coverageWeeks, sizeCurve },
      }),
    );
    const byId = new Map(set.map((row) => [row.id, row]));
    const inMenu = this.choices.categories();
    const known = new Set(inMenu.map(({ id }) => id));
    return [
      ...inMenu.map(
        (category) =>
          byId.get(category.id) ?? { ...category, coverageWeeks: null, sizeCurve: null },
      ),
      ...set.filter(({ id }) => !known.has(id)),
    ];
  });

  constructor() {
    void this.choices.load();
    void this.reading.restart();
  }

  async editCoverage({ id, name, coverageWeeks }: Row): Promise<void> {
    const data: CoveragePanelData = { categoryId: id, name, weeks: coverageWeeks };
    await this.rereadAfter(
      this.panels.open<CoveragePanelData, true>(CoveragePanel, { data }).closed,
    );
  }

  async editCurve({ id, name, sizeCurve }: Row): Promise<void> {
    const sizeCharts = this.choices.sizeCharts();
    const data: SizeCurvePanelData = { categoryId: id, name, weights: sizeCurve, sizeCharts };
    await this.rereadAfter(
      this.panels.open<SizeCurvePanelData, true>(SizeCurvePanel, { data }).closed,
    );
  }

  private async rereadAfter(closed: Promise<true | undefined>): Promise<void> {
    if ((await closed) === true) {
      await this.reading.refresh();
    }
  }
}
