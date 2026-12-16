import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { FolieShopStockDiscrepancyView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PageGestures } from '../../../purchasing/data/gestures';
import { piecesLabel } from '../../../purchasing/data/order-words';
import { CountReminder } from '../../counts/count-reminder/count-reminder';
import { articleName } from '../../data/article-name';
import { expectedDayLabel } from '../../data/incoming-stock';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { DiscrepanciesService } from '../data/discrepancies.service';

type Row = FolieShopStockDiscrepancyView;

interface ShopGroup {
  readonly id: string;
  readonly name: string;
  readonly rows: readonly Row[];
}

/**
 * **Les écarts ouverts** (`documentation/folie-shop/plan-stock.md`, § 8) : des
 * pièces vendues que le stock croyait absentes, par boutique, avec les ventes
 * d'où elles viennent. Un inventaire de ces articles les ferme. **1 appel** à
 * l'ouverture.
 */
@Component({
  selector: 'app-discrepancies-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CountReminder,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
    StockTabs,
  ],
  templateUrl: './discrepancies-page.html',
  styleUrl: './discrepancies-page.scss',
})
export class DiscrepanciesPage {
  private readonly api = inject(DiscrepanciesService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();
  protected readonly gestures = new PageGestures();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly discrepancies = signal<readonly Row[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly shops = computed<readonly ShopGroup[]>(() => {
    const groups = new Map<string, ShopGroup>();
    for (const row of this.discrepancies()) {
      const { locationId: id, locationName: name } = row;
      groups.set(id, { id, name, rows: [...(groups.get(id)?.rows ?? []), row] });
    }
    return [...groups.values()];
  });
  protected readonly columns: readonly FoldTableColumn<Row>[] = [
    { key: 'sku', label: 'Référence', value: (row) => row.sku },
    { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
    { key: 'pieces', label: 'Pièces en écart', numeric: true, value: (row) => row.pieces },
    { key: 'origins', label: 'Vendues le' },
  ];
  protected readonly rowKey = (row: Row): string => row.id;

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.discrepancies.set(await this.api.open());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: Row): Row {
    return row;
  }

  protected originLabel({ soldOn, pieces }: Row['origins'][number]): string {
    return `${expectedDayLabel(soldOn)} (${piecesLabel(pieces)})`;
  }

  protected countMessage({ name }: ShopGroup): string {
    return `Un inventaire s’ouvre sur les articles en écart de « ${name} ». Cherchez-les partout dans la boutique.`;
  }

  async count({ id }: ShopGroup): Promise<void> {
    let countId: string | null = null;
    await this.gestures.run(
      'Inventaire ouvert.',
      'L’inventaire n’a pas pu être ouvert.',
      async () => {
        countId = (await sentOnce(this.intents, id, (key) => this.api.countAll(id, key))).id;
      },
    );
    if (countId === null) {
      // Un inventaire a pu fermer ces écarts entre-temps.
      await this.load();
      return;
    }
    await this.router.navigate(['/folie-shop/stock/inventaires', countId]);
  }
}
