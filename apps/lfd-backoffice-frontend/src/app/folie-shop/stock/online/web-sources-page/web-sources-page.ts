import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopWebSourceView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { WebSourcesService } from '../data/web-sources.service';
import { OnlineShopNotice } from '../online-shop-notice/online-shop-notice';
import { WebSourcePanel, type WebSourcePanelData } from '../web-source-panel/web-source-panel';

type Shop = FolieShopWebSourceView;

const COLUMNS: readonly FoldTableColumn<Shop>[] = [
  { key: 'name', label: 'Boutique', value: (row) => row.locationName },
  { key: 'pickup', label: 'Retrait', value: (row) => (row.pickup ? 'Oui' : 'Non') },
  { key: 'shipping', label: 'Expédition', value: (row) => (row.shipping ? 'Oui' : 'Non') },
  // L'ordre ne départage que des boutiques qui expédient.
  {
    key: 'priority',
    label: 'Ordre',
    numeric: true,
    value: (row) => (row.shipping ? row.priority : '—'),
  },
  {
    key: 'safety',
    label: 'Pièces gardées par article',
    numeric: true,
    value: (row) => (row.pickup || row.shipping ? row.safetyStock : '—'),
  },
];

/**
 * **Les boutiques ouvertes à la vente en ligne**
 * (`documentation/folie-shop/plan-stock.md`, § 7.4) : retrait, expédition, ordre
 * d'essai et stock de sécurité. **1 appel** à l'ouverture, 1 après un réglage.
 */
@Component({
  selector: 'app-web-sources-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    OnlineShopNotice,
    RouterLink,
    StockTabs,
  ],
  templateUrl: './web-sources-page.html',
  styleUrl: './web-sources-page.scss',
})
export class WebSourcesPage {
  private readonly api = inject(WebSourcesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly shops = signal<readonly Shop[]>([]);
  private readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly columns = computed<readonly FoldTableColumn<Shop>[]>(() =>
    this.canWrite() ? [...COLUMNS, { key: 'actions', label: 'Actions' }] : COLUMNS,
  );
  protected readonly rowKey = (row: Shop): string => row.locationId;

  constructor() {
    void this.load();
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected shopOf(row: Shop): Shop {
    return row;
  }

  async edit(shop: Shop): Promise<void> {
    const done = await this.panels.open<WebSourcePanelData, true>(WebSourcePanel, {
      data: { shop },
    }).closed;
    if (done === true) {
      await this.load();
    }
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.shops.set(await this.api.list());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
