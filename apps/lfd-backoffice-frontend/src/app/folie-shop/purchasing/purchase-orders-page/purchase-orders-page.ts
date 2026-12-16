import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type {
  FolieShopPurchaseOrderStatus,
  FolieShopPurchaseOrderSummaryView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  FoldPanelHostService,
  type FoldTabItem,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { expectedDayLabel } from '../../stock/data/incoming-stock';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { DraftOrderPanel } from '../draft-order-panel/draft-order-panel';
import { PurchasingTabs } from '../purchasing-tabs/purchasing-tabs';

type LoadState = 'loading' | 'error' | 'ready';

const TABS: readonly FoldTabItem<FolieShopPurchaseOrderStatus>[] = [
  { key: 'placed', label: 'Passées' },
  { key: 'draft', label: 'Brouillons' },
  { key: 'closed', label: 'Soldées' },
  { key: 'cancelled', label: 'Annulées' },
];

const EMPTY: Readonly<
  Record<FolieShopPurchaseOrderStatus, { readonly title: string; readonly subtitle: string }>
> = {
  placed: {
    title: 'Aucune commande en cours',
    subtitle: 'Une commande commence en brouillon : elle paraît ici une fois passée.',
  },
  draft: {
    title: 'Aucun brouillon',
    subtitle: 'Une nouvelle commande reste un brouillon jusqu’à ce que vous la passiez.',
  },
  closed: {
    title: 'Aucune commande soldée',
    subtitle: 'Une commande se solde quand tout est reçu, ou quand le reste ne viendra pas.',
  },
  cancelled: {
    title: 'Aucune commande annulée',
    subtitle: 'Les brouillons abandonnés se retrouvent ici aussi.',
  },
};

const COLUMNS: readonly FoldTableColumn<FolieShopPurchaseOrderSummaryView>[] = [
  { key: 'reference', label: 'Référence', value: (row) => row.reference },
  { key: 'supplier', label: 'Fournisseur', value: (row) => row.supplierName },
  {
    key: 'supplierReference',
    label: 'Sa référence',
    value: (row) => row.supplierReference ?? '—',
  },
  { key: 'season', label: 'Saison', value: (row) => row.seasonCode ?? '—' },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
  {
    key: 'estimatedArrivalOn',
    label: 'Arrivée estimée',
    value: (row) => expectedDayLabel(row.estimatedArrivalOn),
  },
];

/**
 * **Les commandes fournisseur** (`documentation/folie-shop/plan-stock.md`,
 * § 4.3), un état à la fois : l'API ne les rend pas toutes ensemble.
 * **1 appel** à l'ouverture, un de plus par changement d'onglet.
 */
@Component({
  selector: 'app-purchase-orders-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    PurchasingTabs,
  ],
  templateUrl: './purchase-orders-page.html',
  styleUrl: './purchase-orders-page.scss',
})
export class PurchaseOrdersPage {
  private readonly api = inject(PurchaseOrdersService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly tabs = TABS;
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: FolieShopPurchaseOrderSummaryView): string => row.id;

  readonly tab = signal<FolieShopPurchaseOrderStatus>('placed');
  protected readonly state = signal<LoadState>('loading');
  protected readonly rows = signal<readonly FolieShopPurchaseOrderSummaryView[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));
  protected readonly emptyTitle = computed(() => EMPTY[this.tab()].title);
  protected readonly emptySubtitle = computed(() => EMPTY[this.tab()].subtitle);
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    effect(() => {
      const status = this.tab();
      untracked(() => void this.load(status));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.tab());
  }

  protected async draft(): Promise<void> {
    const id = await this.panels.open<string>(DraftOrderPanel).closed;
    if (id !== undefined) {
      this.open(id);
    }
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/achats/commandes', id]);
  }

  private async load(status: FolieShopPurchaseOrderStatus): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.state.set('loading');
    try {
      const rows = await this.api.list(status);
      if (reading === this.reading) {
        this.rows.set(rows);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
