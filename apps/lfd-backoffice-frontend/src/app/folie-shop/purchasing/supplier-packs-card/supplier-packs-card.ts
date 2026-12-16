import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type {
  FolieShopListedStatus,
  FolieShopSupplierPackView,
  FolieShopSupplierView,
} from '@lfd/backoffice-contracts';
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
  FoldTabPanelComponent,
  FoldTabsComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { statusTabs } from '../../data/reference-status';
import { PageGestures } from '../data/gestures';
import { contentLabel } from '../data/order-words';
import { SuppliersService } from '../data/suppliers.service';
import {
  SupplierPackPanel,
  type SupplierPackPanelData,
} from '../supplier-pack-panel/supplier-pack-panel';

type LoadState = 'loading' | 'error' | 'ready';

const COLUMNS: readonly FoldTableColumn<FolieShopSupplierPackView>[] = [
  { key: 'reference', label: 'Référence', value: (row) => row.reference },
  { key: 'content', label: 'Contenu', value: (row) => contentLabel(row.lines) },
  {
    key: 'pieces',
    label: 'Pièces',
    numeric: true,
    value: (row) => row.lines.reduce((sum, line) => sum + line.pieces, 0),
  },
  { key: 'barcode', label: 'Code-barres', value: (row) => row.barcode ?? '—' },
];

/**
 * **Les cartons d'un fournisseur** (`plan-stock.md`, § 4.2) : déclarer,
 * archiver. Un carton ne se corrige pas : un autre contenu est un autre
 * carton. **1 appel** à l'ouverture.
 */
@Component({
  selector: 'app-supplier-packs-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
  ],
  templateUrl: './supplier-packs-card.html',
  styleUrl: './supplier-packs-card.scss',
})
export class SupplierPacksCard {
  private readonly api = inject(SuppliersService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gestures = new PageGestures();

  readonly supplier = input.required<FolieShopSupplierView>();
  readonly editable = input(false);

  protected readonly tabs = statusTabs('Archivés');
  protected readonly rowKey = (row: FolieShopSupplierPackView): string => row.id;
  readonly tab = signal<FolieShopListedStatus>('active');
  protected readonly state = signal<LoadState>('loading');
  protected readonly packs = signal<readonly FolieShopSupplierPackView[]>([]);
  protected readonly columns = computed(() =>
    this.editable() && this.tab() === 'active'
      ? [...COLUMNS, { key: 'actions', label: 'Actions' }]
      : COLUMNS,
  );
  private readonly supplierId = computed(() => this.supplier().id);
  private reading = 0;

  constructor() {
    effect(() => {
      const supplierId = this.supplierId();
      const status = this.tab();
      untracked(() => void this.load(supplierId, status));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.supplierId(), this.tab());
  }

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected packOf(row: FolieShopSupplierPackView): FolieShopSupplierPackView {
    return row;
  }

  protected async declare(): Promise<void> {
    const { id: supplierId, name: supplierName } = this.supplier();
    const created = await this.panels.open<SupplierPackPanelData, string>(SupplierPackPanel, {
      data: { supplierId, supplierName },
    }).closed;
    if (created !== undefined) {
      this.tab.set('active');
      await this.reload();
    }
  }

  async archive(pack: FolieShopSupplierPackView): Promise<void> {
    const done = await this.gestures.run(
      `Carton ${pack.reference} archivé.`,
      'Le carton n’a pas pu être archivé.',
      () => this.api.archivePack(pack.id),
    );
    if (done) {
      await this.reload();
    }
  }

  private async load(supplierId: string, status: FolieShopListedStatus): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.state.set('loading');
    try {
      const packs = await this.api.packs(supplierId, status);
      if (reading === this.reading) {
        this.packs.set(packs);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
