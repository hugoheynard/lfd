import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { Chart } from '../../../shared/chart/chart';
import type { ShareRow } from '../revenue-format';
import { revenueShareChartOption } from '../revenue-share-chart';

/** **Une ventilation du CA** : l'anneau des parts, et le tableau qui le chiffre. */
@Component({
  selector: 'app-revenue-share-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Chart,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './revenue-share-card.html',
  styleUrl: './revenue-share-card.scss',
})
export class RevenueShareCard {
  readonly title = input.required<string>();
  readonly rows = input.required<readonly ShareRow[]>();
  /** Le CA HT total de la période, formaté : le centre de l'anneau. */
  readonly total = input.required<string>();
  /** Une qualification de l'assiette, sous le titre — quand elle n'est pas le CA entier. */
  readonly subtitle = input<string>();
  /** L'en-tête de la colonne des parts : « % du CA » sauf assiette plus étroite. */
  readonly percentLabel = input('% du CA');

  protected readonly chart = computed(() => revenueShareChartOption(this.rows(), this.total()));

  protected readonly columns = computed((): readonly FoldTableColumn<ShareRow>[] => [
    { key: 'label', label: 'Part' },
    { key: 'orders', label: 'Commandes', numeric: true },
    { key: 'revenue', label: 'CA HT', numeric: true },
    { key: 'percent', label: this.percentLabel(), numeric: true },
    { key: 'delta', label: 'Évolution', numeric: true },
  ]);

  protected readonly rowKey = (row: ShareRow): string => row.key;
  protected readonly empty = { title: 'Aucune vente sur la période.' };
}
