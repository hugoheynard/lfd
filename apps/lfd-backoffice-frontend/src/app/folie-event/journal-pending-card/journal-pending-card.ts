import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type {
  FolieEventLedgerBlockedPieceView,
  FolieEventLedgerEntityView,
  FolieEventLedgerPendingPieceView,
  FolieEventLedgerReadyPieceView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { dayLabel } from '../data/labels';
import { pieceAmount, pieceCount, pieceKind } from '../data/ledger-labels';

const PIECE_COLUMNS: readonly FoldTableColumn<FolieEventLedgerPendingPieceView>[] = [
  { key: 'number', label: 'Numéro', value: (piece) => piece.number },
  { key: 'kind', label: 'Pièce', value: pieceKind },
  { key: 'day', label: 'Jour', value: (piece) => dayLabel(piece.issuedOn) },
  { key: 'buyer', label: 'Acheteur', value: (piece) => piece.buyerName },
];
const AMOUNT_COLUMN: FoldTableColumn<FolieEventLedgerPendingPieceView> = {
  key: 'amount',
  label: 'TTC',
  numeric: true,
  value: pieceAmount,
};

/**
 * **À exporter** : les pièces prêtes et le compte qu'elles prendraient, puis
 * les pièces retenues et leurs raisons. Générer se confirme : c'est définitif.
 */
@Component({
  selector: 'app-fe-journal-pending-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
  ],
  templateUrl: './journal-pending-card.html',
  styleUrl: './journal-pending-card.scss',
})
export class JournalPendingCard {
  readonly entity = input.required<FolieEventLedgerEntityView>();
  readonly canWrite = input(false);
  /** Le fichier peut partir maintenant. */
  readonly enabled = input(false);
  readonly busy = input(false);
  readonly generate = output();

  protected readonly readyColumns: readonly FoldTableColumn<FolieEventLedgerReadyPieceView>[] = [
    ...PIECE_COLUMNS,
    { key: 'account', label: 'Compte', value: (piece) => piece.account },
    AMOUNT_COLUMN,
  ];
  protected readonly blockedColumns: readonly FoldTableColumn<FolieEventLedgerBlockedPieceView>[] =
    [...PIECE_COLUMNS, AMOUNT_COLUMN, { key: 'reasons', label: 'Pourquoi' }];
  protected readonly rowKey = (piece: FolieEventLedgerPendingPieceView): string => piece.invoiceId;

  protected readonly summary = computed(() => {
    const count = this.entity().ready.length;
    return count === 0
      ? 'Aucune pièce prête.'
      : `${pieceCount(count)} prête${count > 1 ? 's' : ''}.`;
  });
  protected readonly confirmation = computed(() => {
    const { ready, name } = this.entity();
    return `${pieceCount(ready.length)} de ${name} dans ce fichier. C’est définitif : une pièce ne part qu’une fois.`;
  });
  protected readonly blockedSummary = computed(() => {
    const { ready, blocked } = this.entity();
    const several = blocked.length > 1;
    const held = `${pieceCount(blocked.length)} retenue${several ? 's' : ''}.`;
    if (ready.length === 0) {
      return held;
    }
    return several
      ? `${held} Elles n’empêchent pas les autres de partir.`
      : `${held} Elle n’empêche pas les autres de partir.`;
  });

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui l'est.
  protected reasonsOf(piece: FolieEventLedgerBlockedPieceView): readonly string[] {
    return piece.reasons;
  }
}
