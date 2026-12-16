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
  FolieShopSupplierInvoiceStatus,
  FolieShopSupplierInvoiceSummaryView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTabItem,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { expectedDayLabel } from '../../../stock/data/incoming-stock';
import { PurchasingTabs } from '../../purchasing-tabs/purchasing-tabs';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';
import { DraftInvoicePanel } from '../draft-invoice-panel/draft-invoice-panel';

type Row = FolieShopSupplierInvoiceSummaryView;

const TABS: readonly FoldTabItem<FolieShopSupplierInvoiceStatus>[] = [
  { key: 'draft', label: 'À valider' },
  { key: 'validated', label: 'Validées' },
  { key: 'reversed', label: 'Annulées' },
  { key: 'cancelled', label: 'Abandonnées' },
];

const EMPTY: Readonly<
  Record<FolieShopSupplierInvoiceStatus, { readonly title: string; readonly subtitle: string }>
> = {
  draft: {
    title: 'Aucune facture à valider',
    subtitle: 'Une facture saisie reste ici jusqu’à ce que vous la validiez.',
  },
  validated: {
    title: 'Aucune facture validée',
    subtitle: 'Une facture paraît ici quand elle est rapprochée des commandes et validée.',
  },
  reversed: {
    title: 'Aucune facture annulée',
    subtitle: 'Une facture validée par erreur se retrouve ici une fois annulée.',
  },
  cancelled: {
    title: 'Aucun brouillon abandonné',
    subtitle: 'Les factures abandonnées avant leur validation se retrouvent ici.',
  },
};

const COLUMNS: readonly FoldTableColumn<Row>[] = [
  { key: 'number', label: 'Numéro', value: (row) => row.number },
  { key: 'supplier', label: 'Fournisseur', value: (row) => row.supplierName },
  { key: 'issuedOn', label: 'Date', value: (row) => expectedDayLabel(row.issuedOn) },
  { key: 'currency', label: 'Devise', value: (row) => row.currencyCode },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
];

/**
 * **Les factures fournisseur** (`documentation/folie-shop/plan-stock.md`,
 * § 4.7), un état à la fois, et au besoin un seul fournisseur. La route demande
 * `folie_shop_stock_value` : aucun montant n'est appelé sans lui.
 *
 * La liste ne porte pas les décimales de chaque devise : le total se lit sur
 * la facture. **1 appel** à l'ouverture, un de plus par changement d'onglet.
 */
@Component({
  selector: 'app-supplier-invoices-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    PurchasingTabs,
  ],
  templateUrl: './supplier-invoices-page.html',
  styleUrl: './supplier-invoices-page.scss',
})
export class SupplierInvoicesPage {
  private readonly api = inject(SupplierInvoicesService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly tabs = TABS;
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: Row): string => row.id;

  readonly tab = signal<FolieShopSupplierInvoiceStatus>('draft');
  readonly supplierId = signal<string | null>(null);
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly all = signal<readonly Row[]>([]);

  private readonly canWrite = computed(() => this.permissions.can('folie_shop_stock_value:write'));
  /** Choisir un fournisseur et une devise se lit sous le droit des achats. */
  private readonly canReadPurchasing = computed(() =>
    this.permissions.can('folie_shop_purchasing:read'),
  );
  protected readonly canDraft = computed(() => this.canWrite() && this.canReadPurchasing());
  protected readonly draftHeld = computed(() => this.canWrite() && !this.canReadPurchasing());
  protected readonly suppliers = computed(() =>
    [...new Map(this.all().map((row) => [row.supplierId, row.supplierName]))]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr')),
  );
  /** Un fournisseur absent de cet onglet ne le vide pas. */
  protected readonly supplier = computed(() =>
    this.suppliers().some(({ value }) => value === this.supplierId()) ? this.supplierId() : null,
  );
  protected readonly rows = computed(() => {
    const supplier = this.supplier();
    return supplier === null
      ? this.all()
      : this.all().filter(({ supplierId }) => supplierId === supplier);
  });
  protected readonly empty = computed(() => EMPTY[this.tab()]);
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
    const id = await this.panels.open<string>(DraftInvoicePanel).closed;
    if (id !== undefined) {
      this.open(id);
    }
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/achats/factures', id]);
  }

  private async load(status: FolieShopSupplierInvoiceStatus): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.state.set('loading');
    try {
      const rows = await this.api.list(status);
      if (reading === this.reading) {
        this.all.set(rows);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
