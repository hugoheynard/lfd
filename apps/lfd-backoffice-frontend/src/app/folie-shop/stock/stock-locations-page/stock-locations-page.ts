import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { FolieShopListedStatus, FolieShopStockLocationView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPopoverComponent,
  FoldPopoverTriggerDirective,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { statusTabs } from '../../data/reference-status';
import { StockLocationsService } from '../data/stock-locations.service';
import { LOCATION_KIND_LABELS } from '../data/stock-places';
import { OpenLocationForm } from '../open-location-form/open-location-form';
import { StockTabs } from '../stock-tabs/stock-tabs';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Les emplacements du stock** (`documentation/folie-shop/plan-stock.md`,
 * § 5.1) : en service ou archivés, l'entrepôt qui héberge chacun, et
 * « Nouvel emplacement ».
 *
 * À l'ouverture : **2 appels**, les deux statuts ensemble — l'hôte d'une
 * quarantaine archivée peut être en service, et son nom se lit dans l'autre
 * liste. Changer d'onglet n'en refait aucun.
 */
@Component({
  selector: 'app-stock-locations-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPopoverComponent,
    FoldPopoverTriggerDirective,
    FoldTabPanelComponent,
    FoldTabsComponent,
    OpenLocationForm,
    StockTabs,
  ],
  templateUrl: './stock-locations-page.html',
  styleUrl: './stock-locations-page.scss',
})
export class StockLocationsPage {
  private readonly api = inject(StockLocationsService);
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsStore);

  protected readonly tabs = statusTabs('Archivés');
  protected readonly rowKey = (row: FolieShopStockLocationView): string => row.id;

  readonly tab = signal<FolieShopListedStatus>('active');
  protected readonly state = signal<LoadState>('loading');
  private readonly all = signal<readonly FolieShopStockLocationView[]>([]);
  protected readonly formOpen = signal(false);

  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly rows = computed(() => this.all().filter((row) => row.status === this.tab()));
  protected readonly active = computed(() => this.all().filter((row) => row.status === 'active'));

  protected readonly columns = computed<readonly FoldTableColumn<FolieShopStockLocationView>[]>(
    () => {
      const names = new Map(this.all().map(({ id, name }) => [id, name]));
      return [
        { key: 'name', label: 'Nom', value: (row) => row.name },
        { key: 'kind', label: 'Sorte', value: (row) => LOCATION_KIND_LABELS[row.kind] },
        {
          key: 'host',
          label: 'Hébergé par',
          value: (row) =>
            row.hostedInId === null ? '—' : (names.get(row.hostedInId) ?? 'Nom indisponible'),
        },
        {
          key: 'bins',
          label: 'Adresses',
          value: (row) =>
            row.kind === 'online'
              ? 'Celles de l’entrepôt'
              : row.bins.filter((bin) => bin.status === 'active').length,
        },
      ];
    },
  );

  constructor() {
    void this.reload();
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    try {
      const [active, archived] = await Promise.all([
        this.api.list('active'),
        this.api.list('archived'),
      ]);
      this.all.set([...active, ...archived]);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/stock/emplacements', id]);
  }
}
