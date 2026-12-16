import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { FolieShopCustomerReturnView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { momentLabel } from '../../../data/day-label';
import { OnlineShopNotice } from '../../online/online-shop-notice/online-shop-notice';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { CustomerReturnsService } from '../data/customer-returns.service';

type Row = FolieShopCustomerReturnView;

const COLUMNS: readonly FoldTableColumn<Row>[] = [
  { key: 'reference', label: 'Retour', value: (row) => row.reference },
  { key: 'line', label: 'Ligne de commande', value: (row) => row.orderLineRef },
  { key: 'warehouse', label: 'Entrepôt', value: (row) => row.warehouse.name },
  {
    key: 'pieces',
    label: 'Pièces contrôlées',
    numeric: true,
    value: ({ lines }) => lines.reduce((sum, { quantity }) => sum + quantity, 0),
  },
  { key: 'received', label: 'Enregistré le', value: (row) => momentLabel(row.receivedAt) },
];

/**
 * **Les retours clients** (`documentation/folie-shop/plan-stock.md`, § 7.3) :
 * les 200 derniers, ou ceux d'une ligne de commande. Des pièces, aucune valeur.
 * **1 appel** à l'ouverture, 1 par recherche.
 */
@Component({
  selector: 'app-customer-returns-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    OnlineShopNotice,
    RouterLink,
    StockTabs,
  ],
  templateUrl: './customer-returns-page.html',
  styleUrl: './customer-returns-page.scss',
})
export class CustomerReturnsPage {
  private readonly api = inject(CustomerReturnsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: Row): string => row.id;
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly typed = signal('');
  /** Ce que la liste montre ; `null` : tout. */
  protected readonly searched = signal<string | null>(null);
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly returns = signal<readonly Row[]>([]);
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    void this.load();
  }

  async search(): Promise<void> {
    const reference = this.typed().trim();
    this.searched.set(reference === '' ? null : reference);
    await this.load();
  }

  async showAll(): Promise<void> {
    this.typed.set('');
    await this.search();
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/stock/retours-clients', id]);
  }

  async load(): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.state.set('loading');
    try {
      const returns = await this.api.list(this.searched());
      if (reading === this.reading) {
        this.returns.set(returns);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
