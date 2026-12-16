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
  FolieShopSupplierReturnStatus,
  FolieShopSupplierReturnSummaryView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTabItem,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { PurchasingTabs } from '../../purchasing-tabs/purchasing-tabs';
import { OUTCOME_LABELS } from '../data/return-words';
import { SupplierReturnsService } from '../data/supplier-returns.service';
import { DraftReturnPanel } from '../draft-return-panel/draft-return-panel';

type Row = FolieShopSupplierReturnSummaryView;

const TABS: readonly FoldTabItem<FolieShopSupplierReturnStatus>[] = [
  { key: 'draft', label: 'À expédier' },
  { key: 'shipped', label: 'À solder' },
  { key: 'settled', label: 'Soldés' },
  { key: 'cancelled', label: 'Abandonnés' },
];

const EMPTY: Readonly<
  Record<FolieShopSupplierReturnStatus, { readonly title: string; readonly subtitle: string }>
> = {
  draft: {
    title: 'Aucun retour à expédier',
    subtitle: 'Commencez-en un quand des pièces défectueuses ou en trop doivent repartir.',
  },
  shipped: {
    title: 'Aucun retour à solder',
    subtitle: 'Un retour expédié attend ici l’avoir du fournisseur, ou son refus.',
  },
  settled: {
    title: 'Aucun retour soldé',
    subtitle: 'Un retour paraît ici une fois l’avoir reçu, ou le refus constaté.',
  },
  cancelled: {
    title: 'Aucun retour abandonné',
    subtitle: 'Les brouillons abandonnés se retrouvent ici.',
  },
};

const ON_DAY = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' });

const COLUMNS: readonly FoldTableColumn<Row>[] = [
  { key: 'reference', label: 'Référence', value: (row) => row.reference },
  { key: 'supplier', label: 'Fournisseur', value: (row) => row.supplierName },
  { key: 'order', label: 'Commande', value: (row) => row.orderReference ?? '—' },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
  {
    key: 'shippedAt',
    label: 'Expédié le',
    value: ({ shippedAt }) => (shippedAt === null ? '—' : ON_DAY.format(new Date(shippedAt))),
  },
];

const OUTCOME: FoldTableColumn<Row> = {
  key: 'outcome',
  label: 'Réponse',
  value: ({ outcome }) => (outcome === null ? '—' : OUTCOME_LABELS[outcome]),
};

/**
 * **Les retours au fournisseur** (`documentation/folie-shop/plan-stock.md`,
 * § 4.8), un état à la fois. Aucun montant n'y paraît. **1 appel** à
 * l'ouverture, un de plus par changement d'onglet.
 */
@Component({
  selector: 'app-supplier-returns-page',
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
  templateUrl: './supplier-returns-page.html',
  styleUrl: './supplier-returns-page.scss',
})
export class SupplierReturnsPage {
  private readonly api = inject(SupplierReturnsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly tabs = TABS;
  protected readonly rowKey = (row: Row): string => row.id;

  readonly tab = signal<FolieShopSupplierReturnStatus>('draft');
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly rows = signal<readonly Row[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));
  protected readonly empty = computed(() => EMPTY[this.tab()]);
  protected readonly columns = computed(() =>
    this.tab() === 'settled' ? [...COLUMNS, OUTCOME] : COLUMNS,
  );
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
    const id = await this.panels.open<string>(DraftReturnPanel).closed;
    if (id !== undefined) {
      this.open(id);
    }
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/achats/retours', id]);
  }

  private async load(status: FolieShopSupplierReturnStatus): Promise<void> {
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
