import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { Router } from '@angular/router';
import type {
  FolieShopArchivedProductStockView,
  FolieShopVariantWithoutStockView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { StockCatalogueService } from '../data/stock-catalogue.service';
import { StockTabs } from '../stock-tabs/stock-tabs';

/** Une des deux listes : lue, en échec, ou en chemin. */
type Listing<T> =
  | { readonly state: 'loading' | 'error' }
  | { readonly state: 'ready'; readonly rows: readonly T[] };

const ARCHIVED_COLUMNS: readonly FoldTableColumn<FolieShopArchivedProductStockView>[] = [
  { key: 'product', label: 'Produit', value: (row) => row.productName.fr },
  { key: 'sku', label: 'Article', value: (row) => row.sku },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
];

const WITHOUT_STOCK_COLUMNS: readonly FoldTableColumn<FolieShopVariantWithoutStockView>[] = [
  { key: 'product', label: 'Produit', value: (row) => row.productName.fr },
  { key: 'sku', label: 'Article', value: (row) => row.sku },
  {
    key: 'published',
    label: 'Boutique en ligne',
    value: (row) => (row.productPublished ? 'En ligne' : 'En préparation'),
  },
];

/**
 * **Le stock à surveiller** (`documentation/folie-shop/plan-stock.md`, § 12) :
 * ce qui reste d'un produit archivé, et les déclinaisons sans une pièce. Une
 * ligne ouvre l'article, où se lit ce qui arrive.
 *
 * À l'ouverture : **2 appels**, indépendants : l'un en échec ne cache pas l'autre.
 */
@Component({
  selector: 'app-stock-watch-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    StockTabs,
  ],
  templateUrl: './stock-watch-page.html',
  styleUrl: './stock-watch-page.scss',
})
export class StockWatchPage {
  private readonly api = inject(StockCatalogueService);
  private readonly router = inject(Router);

  protected readonly archivedColumns = ARCHIVED_COLUMNS;
  protected readonly withoutStockColumns = WITHOUT_STOCK_COLUMNS;
  protected readonly rowKey = (row: { readonly sku: string }): string => row.sku;

  protected readonly archived = signal<Listing<FolieShopArchivedProductStockView>>({
    state: 'loading',
  });
  protected readonly withoutStock = signal<Listing<FolieShopVariantWithoutStockView>>({
    state: 'loading',
  });

  constructor() {
    void this.loadArchived();
    void this.loadWithoutStock();
  }

  async loadArchived(): Promise<void> {
    await this.read(this.archived, () => this.api.archivedProducts());
  }

  async loadWithoutStock(): Promise<void> {
    await this.read(this.withoutStock, () => this.api.withoutStock());
  }

  protected openItem(sku: string): void {
    void this.router.navigate(['/folie-shop/stock/articles', sku]);
  }

  private async read<T>(
    listing: WritableSignal<Listing<T>>,
    call: () => Promise<readonly T[]>,
  ): Promise<void> {
    listing.set({ state: 'loading' });
    try {
      listing.set({ state: 'ready', rows: await call() });
    } catch {
      listing.set({ state: 'error' });
    }
  }
}
