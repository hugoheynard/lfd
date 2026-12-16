import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { FolieShopWriteOffView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { factWhen } from '../../../../shared/journal/units';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import {
  WRITE_OFF_REASON_LABELS,
  WRITE_OFF_STATUS_LABELS,
  WRITE_OFF_STATUS_TONES,
} from '../data/write-off-words';
import { type WriteOffFilter, WriteOffsService } from '../data/write-offs.service';

type Row = FolieShopWriteOffView;

const TABS: readonly FoldTabItem<WriteOffFilter>[] = [
  { key: 'all', label: 'Toutes' },
  { key: 'pending_approval', label: 'À approuver' },
  { key: 'posted', label: 'Sorties du stock' },
  { key: 'rejected', label: 'Refusées' },
];

/**
 * **Les pertes** (`documentation/folie-shop/plan-stock.md`, § 5.8) : ce qui
 * est cassé, volé, égaré ou donné en échantillon, par état. Des pièces, aucune
 * valeur. **1 appel** à l'ouverture, 1 de plus par onglet.
 */
@Component({
  selector: 'app-write-offs-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    RouterLink,
    StockTabs,
  ],
  templateUrl: './write-offs-page.html',
  styleUrl: './write-offs-page.scss',
})
export class WriteOffsPage {
  private readonly api = inject(WriteOffsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly tabs = TABS;
  protected readonly statusLabels = WRITE_OFF_STATUS_LABELS;
  protected readonly statusTones = WRITE_OFF_STATUS_TONES;
  protected readonly columns: readonly FoldTableColumn<Row>[] = [
    { key: 'reference', label: 'Perte', value: (row) => row.reference },
    { key: 'location', label: 'Emplacement', value: (row) => row.location.name },
    { key: 'reason', label: 'Motif', value: (row) => WRITE_OFF_REASON_LABELS[row.reason] },
    {
      key: 'pieces',
      label: 'Pièces',
      numeric: true,
      value: ({ lines }) => lines.reduce((sum, { quantity }) => sum + quantity, 0),
    },
    { key: 'declared', label: 'Déclarée le', value: (row) => factWhen(row.declaredAt) },
    { key: 'status', label: 'État' },
  ];
  protected readonly rowKey = (row: Row): string => row.id;

  readonly tab = signal<WriteOffFilter>('all');
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly writeOffs = signal<readonly Row[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    effect(() => {
      const tab = this.tab();
      untracked(() => void this.load(tab));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.tab());
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: Row): Row {
    return row;
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/stock/pertes', id]);
  }

  private async load(tab: WriteOffFilter): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.state.set('loading');
    try {
      const writeOffs = await this.api.list(tab);
      if (reading === this.reading) {
        this.writeOffs.set(writeOffs);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
