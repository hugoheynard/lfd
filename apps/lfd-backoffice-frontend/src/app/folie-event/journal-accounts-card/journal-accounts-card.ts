import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { FolieEventBusinessLedgerAccountView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  type FoldTableColumn,
} from 'fold-ng';

/**
 * **Comptes des sociétés clientes** : au compte commun tant que l'équipe ne
 * leur en a pas ouvert un.
 */
@Component({
  selector: 'app-fe-journal-accounts-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
  ],
  templateUrl: './journal-accounts-card.html',
  styleUrl: './journal-accounts-card.scss',
})
export class JournalAccountsCard {
  readonly accounts = input.required<readonly FolieEventBusinessLedgerAccountView[]>();
  /** Le compte commun des sociétés ; `null` : le journal n'est pas réglé. */
  readonly commonAccount = input<string | null>(null);
  readonly canWrite = input(false);
  readonly openAccount = output<FolieEventBusinessLedgerAccountView>();

  protected readonly rowKey = (row: FolieEventBusinessLedgerAccountView): string => row.siren;
  protected readonly columns = computed(
    (): readonly FoldTableColumn<FolieEventBusinessLedgerAccountView>[] => [
      { key: 'name', label: 'Société', value: (row) => row.name },
      { key: 'siren', label: 'SIREN', value: (row) => row.siren },
      { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieceCount },
      { key: 'code', label: 'Compte', value: (row) => row.code ?? this.commonLabel() },
      ...(this.canWrite() ? [{ key: 'open', label: 'Compte à elle' }] : []),
    ],
  );
  private readonly commonLabel = computed(() => {
    const common = this.commonAccount();
    return common === null ? 'Compte commun, à régler' : `${common} (compte commun)`;
  });

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui l'est.
  protected of(row: FolieEventBusinessLedgerAccountView): FolieEventBusinessLedgerAccountView {
    return row;
  }
}
