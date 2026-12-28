import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { FolieEventLedgerExportFileView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { startLabel } from '../data/labels';

const COLUMNS: readonly FoldTableColumn<FolieEventLedgerExportFileView>[] = [
  { key: 'reference', label: 'Référence', value: (file) => file.reference },
  { key: 'created', label: 'Généré le', value: (file) => startLabel(file.createdAt) },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (file) => file.pieceCount },
  { key: 'range', label: 'De … à …', value: (file) => `${file.firstNumber} → ${file.lastNumber}` },
  { key: 'net', label: 'Net TTC', numeric: true, value: (file) => formatCents(file.netTtcCents) },
  { key: 'download', label: 'Fichier' },
];

/** **Fichiers générés** : gardés tels quels, ils se retéléchargent à l'identique. */
@Component({
  selector: 'app-fe-journal-files-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
  ],
  templateUrl: './journal-files-card.html',
  styleUrl: './journal-files-card.scss',
})
export class JournalFilesCard {
  readonly files = input.required<readonly FolieEventLedgerExportFileView[]>();
  /** L'identifiant du fichier en cours de téléchargement. */
  readonly downloading = input<string | null>(null);
  readonly download = output<FolieEventLedgerExportFileView>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (file: FolieEventLedgerExportFileView): string => file.id;

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui l'est.
  protected of(file: FolieEventLedgerExportFileView): FolieEventLedgerExportFileView {
    return file;
  }
}
