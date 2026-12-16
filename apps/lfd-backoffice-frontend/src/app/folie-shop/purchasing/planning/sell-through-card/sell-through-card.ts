import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import type { FolieShopProductSellThroughView } from '@lfd/backoffice-contracts';
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { expectedDayLabel } from '../../../stock/data/incoming-stock';
import { shareLabel } from '../data/planning-words';
import { Reading } from '../data/reading';
import { SeasonsService } from '../data/seasons.service';
import { ReadingSection } from '../reading-section/reading-section';
import { SellThroughWeeks } from '../sell-through-weeks/sell-through-weeks';

type Product = FolieShopProductSellThroughView;

const WHOLE = 1000;

const COLUMNS: readonly FoldTableColumn<Product>[] = [
  { key: 'name', label: 'Produit', value: (row) => row.productName.fr },
  { key: 'received', label: 'Reçues', numeric: true, value: (row) => row.received },
  { key: 'sold', label: 'Vendues', numeric: true, value: (row) => row.sold },
  { key: 'share', label: 'Écoulé', numeric: true, value: (row) => shareLabel(row.permille) },
];

/**
 * **L'écoulement d'une saison** (`plan-stock.md`, § 10.3 bis) : la part vendue de
 * ce qui a été reçu. Avant la première vente, il n'y a pas de semaine à montrer.
 * **1 appel** à l'ouverture.
 */
@Component({
  selector: 'app-sell-through-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    ReadingSection,
    SellThroughWeeks,
  ],
  templateUrl: './sell-through-card.html',
  styleUrl: './sell-through-card.scss',
})
export class SellThroughCard {
  private readonly api = inject(SeasonsService);

  readonly seasonId = input.required<string>();

  protected readonly reading = new Reading(() => this.api.sellThrough(this.seasonId()));
  protected readonly products = computed(() => this.reading.value()?.products ?? []);
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: Product): string => row.productId;
  /** Le premier jour de vente, tant que la vente n'a pas commencé. */
  protected readonly startsOn = computed(() => {
    const view = this.reading.value();
    return view === null || view.products.some(({ weeks }) => weeks.length > 0)
      ? null
      : expectedDayLabel(view.salesFrom);
  });
  protected readonly receivedFrom = computed(() =>
    expectedDayLabel(this.reading.value()?.receivedFrom ?? ''),
  );
  protected readonly beyond = computed(() =>
    this.products().some(
      ({ permille, sizes }) =>
        (permille ?? 0) > WHOLE || sizes.some((size) => (size.permille ?? 0) > WHOLE),
    ),
  );

  constructor() {
    effect(() => {
      this.seasonId();
      untracked(() => void this.reading.restart());
    });
  }

  /** Typage du gabarit : `let-row` d'un tiroir fold n'est pas typé. */
  protected productOf(row: Product): Product {
    return row;
  }
}
