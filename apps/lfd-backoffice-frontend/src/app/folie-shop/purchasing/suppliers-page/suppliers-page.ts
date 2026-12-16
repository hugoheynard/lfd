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
import type { FolieShopListedStatus, FolieShopSupplierView } from '@lfd/backoffice-contracts';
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
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { statusTabs } from '../../data/reference-status';
import { codeLabel, countryName } from '../data/iso-names';
import { SuppliersService } from '../data/suppliers.service';
import { PurchasingTabs } from '../purchasing-tabs/purchasing-tabs';
import { SupplierPanel } from '../supplier-panel/supplier-panel';

type LoadState = 'loading' | 'error' | 'ready';

const COLUMNS: readonly FoldTableColumn<FolieShopSupplierView>[] = [
  { key: 'name', label: 'Nom', value: (row) => row.name },
  {
    key: 'country',
    label: 'Pays',
    value: (row) => codeLabel(row.countryCode, countryName(row.countryCode)),
  },
  { key: 'currency', label: 'Devise', value: (row) => row.currencyCode },
  {
    key: 'lead',
    label: 'Délai total',
    value: (row) => `${String(row.manufacturingLeadDays + row.transitLeadDays)} j`,
  },
];

/**
 * **Les fournisseurs** de la Folie Shop
 * (`documentation/folie-shop/plan-stock.md`, § 4.1), en service ou archivés.
 * **1 appel** à l'ouverture, un de plus par changement d'onglet.
 */
@Component({
  selector: 'app-suppliers-page',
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
  templateUrl: './suppliers-page.html',
  styleUrl: './suppliers-page.scss',
})
export class SuppliersPage {
  private readonly api = inject(SuppliersService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly tabs = statusTabs('Archivés');
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: FolieShopSupplierView): string => row.id;

  readonly tab = signal<FolieShopListedStatus>('active');
  protected readonly state = signal<LoadState>('loading');
  protected readonly rows = signal<readonly FolieShopSupplierView[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));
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

  protected async declare(): Promise<void> {
    const id = await this.panels.open<string>(SupplierPanel).closed;
    if (id !== undefined) {
      this.open(id);
    }
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/achats/fournisseurs', id]);
  }

  private async load(status: FolieShopListedStatus): Promise<void> {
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
