import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import type { V1ConversionJournalEntryView } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPaginatorComponent,
  type FoldPaginatorLabels,
  type FoldTableColumn,
} from 'fold-ng';

import { instant } from '../../invoice-dossier-format';
import { V1ConversionService } from '../../v1-conversion.service';

const PAGE_SIZE = 50;

const PROOF_LABELS: Readonly<Record<V1ConversionJournalEntryView['proofLevel'], string>> = {
  sha: 'À l’octet',
  contenu: 'Par le contenu',
  sans_document: 'Sans document',
};

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'number', label: 'Numéro' },
  { key: 'proof', label: 'Preuve' },
  { key: 'images', label: 'Images différentes' },
  { key: 'convertedAt', label: 'Convertie le' },
];

/** Le paginator parle anglais par défaut ; cet écran, non. */
const PAGINATOR_LABELS: FoldPaginatorLabels = {
  pageSize: 'Conversions par page',
  perPage: 'par page',
  nav: 'Pagination du journal des conversions',
  previous: 'Page précédente',
  next: 'Page suivante',
  empty: 'Aucune conversion',
  page: (page) => `Page ${page}`,
  range: (start, end, total) => `${start}–${end} sur ${total}`,
};

/**
 * **Le journal des conversions** (`invoice_body_conversion`), le plus récent
 * d'abord, paginé. Se relit quand `revision` monte — après une conversion.
 */
@Component({
  selector: 'app-v1-conversion-journal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldPaginatorComponent,
  ],
  templateUrl: './v1-conversion-journal.html',
})
export class V1ConversionJournal {
  private readonly api = inject(V1ConversionService);

  readonly revision = input(0);

  protected readonly columns = COLUMNS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly paginatorLabels = PAGINATOR_LABELS;
  protected readonly entries = signal<readonly V1ConversionJournalEntryView[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);

  protected readonly rowKey = (row: V1ConversionJournalEntryView): string => row.invoiceId;

  constructor() {
    effect(() => {
      this.revision();
      void this.load(1);
    });
  }

  protected async load(page: number): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const view = await this.api.journal(page, PAGE_SIZE);
      this.entries.set(view.entries);
      this.total.set(view.total);
      this.page.set(view.page);
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Le journal des conversions est illisible.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected proofLabel(row: V1ConversionJournalEntryView): string {
    return PROOF_LABELS[row.proofLevel];
  }

  protected instantOf(iso: string): string {
    return instant(iso);
  }
}
