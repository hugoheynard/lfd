import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { LedgerExportFileView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { euros, instant } from '../../../invoice-dossier-format';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'created', label: 'Généré le' },
  { key: 'file', label: 'Fichier' },
  { key: 'entity', label: 'Société' },
  { key: 'pieces', label: 'Pièces', numeric: true },
  { key: 'amount', label: 'Net TTC', numeric: true },
  { key: 'download', label: 'Télécharger' },
];

/** **Fichiers générés** : l'historique de l'export comptable, le plus récent en haut. */
@Component({
  selector: 'app-ledger-export-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
  ],
  templateUrl: './ledger-export-history.html',
})
export class LedgerExportHistory {
  readonly files = input.required<readonly LedgerExportFileView[]>();
  /** L'identifiant du fichier en cours de téléchargement. */
  readonly downloading = input<string | null>(null);
  readonly download = output<LedgerExportFileView>();

  protected readonly columns = COLUMNS;
  protected readonly euros = euros;
  protected readonly instant = instant;
  protected readonly rowKey = (file: LedgerExportFileView): string => file.id;

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(file: LedgerExportFileView): LedgerExportFileView {
    return file;
  }
}
