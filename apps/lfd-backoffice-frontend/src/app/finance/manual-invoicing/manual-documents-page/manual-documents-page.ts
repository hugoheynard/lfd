import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldSelectOption,
  type FoldTableColumn,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../../auth/permissions.store';
import { day, euros } from '../../../comptabilite/invoice-dossier-format';
import {
  DOCUMENT_STATE_LABELS,
  filteredDocuments,
  manualDocumentRows,
  type ManualDocumentRow,
  type ManualDocumentState,
} from '../manual-documents';
import { BUYER_KIND_LABELS } from '../manual-invoice-format';
import { ManualInvoicesService } from '../manual-invoices.service';
import { ManualQuotesService } from '../manual-quotes.service';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'quote', label: 'Devis' },
  { key: 'invoice', label: 'Facture' },
  { key: 'state', label: 'État' },
  { key: 'date', label: 'Date' },
  { key: 'buyer', label: 'Acheteur' },
  { key: 'entity', label: 'Entité' },
  { key: 'ledger', label: 'Comptabilité' },
  { key: 'total', label: 'TTC', numeric: true },
];

/** Dans l'ordre de la vie d'une pièce. */
const STATES: readonly ManualDocumentState[] = [
  'draft',
  'sent',
  'invoiced',
  'issued',
  'declined',
  'expired',
];

/**
 * **Comptabilité › Devis / Factures libres**
 * (`plan-articles-de-la-facture-libre.md`, § 3) : une seule liste, où un devis
 * et sa facture tiennent sur une ligne. Les deux listes du serveur se lisent
 * entières, sans page : le tri et les filtres se font ici, aucun montant.
 */
@Component({
  selector: 'app-manual-documents-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './manual-documents-page.html',
  styleUrl: './manual-documents-page.scss',
})
export class ManualDocumentsPage {
  private readonly quotes = inject(ManualQuotesService);
  private readonly invoices = inject(ManualInvoicesService);
  private readonly permissions = inject(PermissionsStore);

  /** La saisie lit les entités et les activités (`company_finance`). */
  protected readonly canCreate = computed(
    () =>
      this.permissions.can('manual_invoices:write') && this.permissions.can('company_finance:read'),
  );

  private readonly all = signal<readonly ManualDocumentRow[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);

  protected readonly state = signal<ManualDocumentState | null>(null);
  protected readonly entityId = signal<string | null>(null);
  protected readonly text = signal('');

  protected readonly rows = computed(() =>
    filteredDocuments(this.all(), {
      state: this.state(),
      entityId: this.entityId(),
      text: this.text(),
    }),
  );
  protected readonly empty = computed(() => this.all().length === 0);

  protected readonly stateOptions = STATES.map((state) => ({
    value: state,
    label: DOCUMENT_STATE_LABELS[state],
  }));
  /** Les entités qui ont une pièce : aucune lecture de plus, donc aucun droit de plus. */
  protected readonly entityOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    [...new Map(this.all().map(({ entity }) => [entity.id, entity.name]))].map(
      ([value, label]) => ({
        value,
        label,
      }),
    ),
  );

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: ManualDocumentRow): string => row.key;
  protected readonly day = day;
  protected readonly euros = euros;

  constructor() {
    void this.load();
  }

  protected stateLabel(row: ManualDocumentRow): string {
    return DOCUMENT_STATE_LABELS[row.state];
  }

  protected kindLabel(row: ManualDocumentRow): string {
    return BUYER_KIND_LABELS[row.buyerKind];
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const [{ quotes }, { invoices }] = await Promise.all([
        this.quotes.list({}),
        this.invoices.list({}),
      ]);
      this.all.set(manualDocumentRows(quotes, invoices));
    } catch (caught) {
      this.loadError.set(
        httpErrorMessage(caught, 'Les devis et les factures libres sont illisibles.'),
      );
    } finally {
      this.loading.set(false);
    }
  }

  protected clearFilters(): void {
    this.state.set(null);
    this.entityId.set(null);
    this.text.set('');
  }
}
