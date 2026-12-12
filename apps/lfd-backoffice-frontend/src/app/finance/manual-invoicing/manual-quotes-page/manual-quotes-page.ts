import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  MANUAL_QUOTE_STATES,
  type ManualQuoteState,
  type ManualQuoteSummaryView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { PermissionsStore } from '../../../auth/permissions.store';
import { day, euros } from '../../../comptabilite/invoice-dossier-format';
import { BUYER_KIND_LABELS } from '../manual-invoice-format';
import { QUOTE_STATE_LABELS } from '../manual-quote-format';
import { ManualQuotesService } from '../manual-quotes.service';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'number', label: 'Devis' },
  { key: 'state', label: 'État' },
  { key: 'buyer', label: 'Acheteur' },
  { key: 'validUntil', label: 'Valable jusqu’au' },
  { key: 'total', label: 'TTC', numeric: true },
  { key: 'invoice', label: 'Facture' },
];

/**
 * **Comptabilité › Devis** (`plan-facture-libre.md`, § 2.12 decies) : les
 * devis libres, les plus récents d'abord — état (« expiré » jugé par le
 * serveur au jour de Paris), validité, montant, facture liée — filtrés par
 * état. Aucun montant n'est calculé ici.
 */
@Component({
  selector: 'app-manual-quotes-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './manual-quotes-page.html',
  styleUrl: './manual-quotes-page.scss',
})
export class ManualQuotesPage {
  private readonly api = inject(ManualQuotesService);
  private readonly permissions = inject(PermissionsStore);

  /** La saisie lit les entités et les activités (`company_finance`), comme la facture libre. */
  protected readonly canCreate = computed(
    () =>
      this.permissions.can('manual_invoices:write') && this.permissions.can('company_finance:read'),
  );
  protected readonly stateFilter = signal<ManualQuoteState | null>(null);
  protected readonly rows = signal<readonly ManualQuoteSummaryView[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);

  protected readonly stateOptions = MANUAL_QUOTE_STATES.map((state) => ({
    value: state,
    label: QUOTE_STATE_LABELS[state],
  }));
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: ManualQuoteSummaryView): string => row.id;
  protected readonly euros = euros;
  protected readonly day = day;

  constructor() {
    effect(() => {
      void this.load(this.stateFilter());
    });
  }

  protected stateLabel(row: ManualQuoteSummaryView): string {
    return QUOTE_STATE_LABELS[row.state];
  }

  protected kindLabel(row: ManualQuoteSummaryView): string {
    return BUYER_KIND_LABELS[row.buyerKind];
  }

  protected async load(state: ManualQuoteState | null = this.stateFilter()): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const view = await this.api.list(state === null ? {} : { state });
      this.rows.set(view.quotes);
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'La liste des devis est illisible.'));
    } finally {
      this.loading.set(false);
    }
  }
}
