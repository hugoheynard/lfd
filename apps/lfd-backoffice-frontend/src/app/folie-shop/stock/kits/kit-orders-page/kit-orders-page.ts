import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { FolieShopKitOrderView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { factWhen } from '../../../../shared/journal/units';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { KIT_OPERATION_LABELS, kitName } from '../data/kit-words';
import { KitsService } from '../data/kits.service';

type Row = FolieShopKitOrderView;

/** Ce que le serveur rend au plus (`LIST_LIMIT`, vérifié le 2026-12-16). */
const LIST_LIMIT = 200;

/**
 * **Les kits assemblés et désassemblés** (`documentation/folie-shop/plan-stock.md`,
 * § 7.5), les derniers d'abord. Des pièces, aucune valeur. **1 appel** à
 * l'ouverture.
 */
@Component({
  selector: 'app-kit-orders-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
    StockTabs,
  ],
  templateUrl: './kit-orders-page.html',
  styleUrl: './kit-orders-page.scss',
})
export class KitOrdersPage {
  private readonly api = inject(KitsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly limit = LIST_LIMIT;
  protected readonly columns: readonly FoldTableColumn<Row>[] = [
    { key: 'reference', label: 'Numéro', value: (row) => row.reference },
    { key: 'operation', label: 'Geste', value: (row) => KIT_OPERATION_LABELS[row.operation] },
    { key: 'kit', label: 'Kit', value: kitName },
    { key: 'quantity', label: 'Kits', numeric: true, value: (row) => row.quantity },
    {
      key: 'place',
      label: 'Où',
      value: ({ location, binCode }) => `${location.name}, ${binCode}`,
    },
    { key: 'performed', label: 'Le', value: (row) => factWhen(row.performedAt) },
  ];
  protected readonly rowKey = (row: Row): string => row.id;

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly orders = signal<readonly Row[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));

  constructor() {
    void this.load();
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/stock/assemblages', id]);
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.orders.set(await this.api.orders());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
