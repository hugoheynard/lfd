import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type {
  FolieShopProductSellThroughView,
  FolieShopSellThroughWeekView,
  FolieShopSizeSellThroughView,
} from '@lfd/backoffice-contracts';
import {
  FoldDataTableComponent,
  FoldListboxComponent,
  type FoldSelectOption,
  type FoldTableColumn,
} from 'fold-ng';

import { expectedDayLabel } from '../../../stock/data/incoming-stock';
import { shareLabel } from '../data/planning-words';

type Size = FolieShopSizeSellThroughView;
type Week = FolieShopSellThroughWeekView;

/** Toutes tailles : ce n'est le code d'aucune. */
const ALL_SIZES = '';

const SIZE_COLUMNS: readonly FoldTableColumn<Size>[] = [
  { key: 'size', label: 'Taille', value: (row) => row.sizeCode ?? 'Sans taille' },
  { key: 'received', label: 'Reçues', numeric: true, value: (row) => row.received },
  { key: 'sold', label: 'Vendues', numeric: true, value: (row) => row.sold },
  { key: 'share', label: 'Écoulé', numeric: true, value: (row) => shareLabel(row.permille) },
];

const WEEK_COLUMNS: readonly FoldTableColumn<Week>[] = [
  { key: 'week', label: 'Semaine du', value: (row) => expectedDayLabel(row.monday) },
  { key: 'sold', label: 'Vendues cette semaine', numeric: true, value: (row) => row.sold },
  { key: 'soldToDate', label: 'Vendues en tout', numeric: true, value: (row) => row.soldToDate },
  {
    key: 'receivedToDate',
    label: 'Reçues en tout',
    numeric: true,
    value: (row) => row.receivedToDate,
  },
  { key: 'share', label: 'Écoulé', numeric: true, value: (row) => shareLabel(row.permille) },
];

/**
 * **L'écoulement d'un produit** (`plan-stock.md`, § 10.3 bis) : taille par
 * taille, puis semaine après semaine, pour une taille ou pour toutes. Aucun
 * appel : la carte a tout lu.
 */
@Component({
  selector: 'app-sell-through-weeks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldDataTableComponent, FoldListboxComponent],
  templateUrl: './sell-through-weeks.html',
  styleUrl: './sell-through-weeks.scss',
})
export class SellThroughWeeks {
  readonly product = input.required<FolieShopProductSellThroughView>();

  /** La taille montrée — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly size = signal(ALL_SIZES);

  protected readonly sizeColumns = SIZE_COLUMNS;
  protected readonly weekColumns = WEEK_COLUMNS;
  protected readonly sizeKey = (row: Size): string => row.sizeCode ?? ALL_SIZES;
  protected readonly weekKey = (row: Week): string => row.monday;
  protected readonly sized = computed(() =>
    this.product().sizes.some(({ sizeCode }) => sizeCode !== null),
  );
  protected readonly sizeOptions = computed<readonly FoldSelectOption<string>[]>(() => [
    { value: ALL_SIZES, label: 'Toutes les tailles' },
    ...this.product().sizes.flatMap(({ sizeCode }) =>
      sizeCode === null ? [] : [{ value: sizeCode, label: sizeCode }],
    ),
  ]);
  protected readonly weeks = computed<readonly Week[]>(() => {
    const size = this.size();
    const product = this.product();
    return size === ALL_SIZES
      ? product.weeks
      : (product.sizes.find(({ sizeCode }) => sizeCode === size)?.weeks ?? []);
  });
}
