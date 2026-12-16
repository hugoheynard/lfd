import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieShopShopSalesLineView,
  FolieShopShopSalesView,
  FolieShopSoldPiecesView,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldDataTableRowNoteDirective,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { factWhen } from '../../../../shared/journal/units';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName, namedSku } from '../../data/article-name';
import { expectedDayLabel } from '../../data/incoming-stock';
import { namedList } from '../../receiving/data/named-list';
import { ShopSalesService } from '../data/shop-sales.service';

/**
 * **Les ventes d'un jour** (`documentation/folie-shop/plan-stock.md`, § 8) : ce
 * que la caisse dit, ce que le stock en a sorti, et ce qui manquait. Une saisie
 * ne se modifie plus. **1 appel** à l'ouverture.
 */
@Component({
  selector: 'app-shop-sale-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldDataTableRowNoteDirective,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './shop-sale-page.html',
  styleUrl: './shop-sale-page.scss',
})
export class ShopSalePage {
  private readonly api = inject(ShopSalesService);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly sales = signal<FolieShopShopSalesView | null>(null);
  protected readonly title = computed(() => {
    const sales = this.sales();
    return sales === null
      ? 'Ventes d’une boutique'
      : `${sales.shop.name}, ${expectedDayLabel(sales.soldOn)}`;
  });
  protected readonly recorded = computed(() => {
    const sales = this.sales();
    return sales === null
      ? ''
      : `Saisies le ${factWhen(sales.recordedAt)}${sales.supplement ? ', en complément' : ''}.`;
  });
  protected readonly missing = computed(() => {
    // D'un kit virtuel, ce sont les pièces de ses composants qui manquent.
    const pieces = (this.sales()?.lines ?? [])
      .flatMap((line) => (line.components.length === 0 ? [line] : line.components))
      .reduce((sum, { missing }) => sum + missing, 0);
    return pieces === 0 ? null : piecesLabel(pieces);
  });
  protected readonly released = computed(() => {
    const holders = this.sales()?.releasedHolders ?? [];
    return holders.length === 0 ? null : namedList(holders);
  });
  protected readonly columns: readonly FoldTableColumn<FolieShopShopSalesLineView>[] = [
    { key: 'sku', label: 'Référence', value: (line) => line.sku },
    { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
    { key: 'quantity', label: 'Vendues', numeric: true, value: (line) => line.quantity },
    { key: 'posted', label: 'Sorties du stock', numeric: true, value: (line) => line.posted },
    { key: 'missing', label: 'En écart', numeric: true, value: (line) => line.missing },
  ];
  protected readonly rowKey = (line: FolieShopShopSalesLineView): string => line.sku;

  protected readonly hasComponents = (line: FolieShopShopSalesLineView): boolean =>
    line.components.length > 0;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  /** Typage du gabarit : `let-row` d'une note fold n'est pas typé. */
  protected lineOf(line: FolieShopShopSalesLineView): FolieShopShopSalesLineView {
    return line;
  }

  /** « FS-MUG, Mug : 4 pièces, et 1 en écart ». */
  protected pieceLabel({ sku, article, posted, missing }: FolieShopSoldPiecesView): string {
    const gap = missing === 0 ? '' : `, et ${String(missing)} en écart`;
    return `${namedSku(sku, article)} : ${piecesLabel(posted)}${gap}`;
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      this.sales.set(await this.api.one(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
