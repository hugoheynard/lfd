import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import type { ShareRow } from '../revenue-format';

/** **Une ventilation du CA** : une ligne par part, et son évolution. */
@Component({
  selector: 'app-revenue-share-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './revenue-share-card.html',
})
export class RevenueShareCard {
  readonly title = input.required<string>();
  readonly rows = input.required<readonly ShareRow[]>();

  protected readonly columns: readonly FoldTableColumn<ShareRow>[] = [
    { key: 'label', label: 'Part' },
    { key: 'orders', label: 'Commandes', numeric: true },
    { key: 'revenue', label: 'CA HT', numeric: true },
    { key: 'percent', label: '% du CA', numeric: true },
    { key: 'delta', label: 'Évolution', numeric: true },
  ];

  protected readonly rowKey = (row: ShareRow): string => row.key;
  protected readonly empty = { title: 'Aucune vente sur la période.' };
}
