import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LEDGER_CODE_MAX_LENGTH,
  LEDGER_CODE_PATTERN,
  type AssignedLedgerAccountView,
  type PendingLedgerAccountView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDataTableRowNoteDirective,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { blobRefusalMessage } from '../../shared/download/blob-refusal';
import { saveBlob } from '../../shared/download/save-blob';
import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import { LedgerAccountsService } from '../ledger-accounts.service';
import { ledgerAccountWarnings } from './ledger-account-warnings';

const CLIENT_COLUMNS: readonly FoldTableColumn[] = [
  { key: 'name', label: 'Client' },
  { key: 'siren', label: 'SIREN' },
  { key: 'reference', label: 'Référence' },
];
const CODE_COLUMN: FoldTableColumn = { key: 'code', label: 'Code comptable' };
const COLUMNS: readonly FoldTableColumn[] = [...CLIENT_COLUMNS, CODE_COLUMN];

const ASSIGN_INTENT = 'ledger-accounts';

/**
 * **Finance › Codes comptables** : le code de chaque client facturé, proposé
 * depuis sa raison sociale, validé ici une fois, puis figé. Figer demande une
 * confirmation : aucun geste ne revient en arrière. Une ligne laissée vide
 * reste à faire ; une ligne mal formée retient toute la validation.
 */
@Component({
  selector: 'app-codes-comptables-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDataTableRowNoteDirective,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
  ],
  templateUrl: './codes-comptables-page.html',
  styleUrl: './codes-comptables-page.scss',
})
export class CodesComptablesPage {
  private readonly api = inject(LedgerAccountsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly pending = signal<readonly PendingLedgerAccountView[]>([]);
  protected readonly assigned = signal<readonly AssignedLedgerAccountView[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly gestureError = signal<string | null>(null);
  protected readonly confirming = signal(false);
  protected readonly saving = signal(false);
  protected readonly exporting = signal(false);

  /** Ce que la comptabilité a saisi à la place de la proposition, par client. */
  private readonly typed = signal<ReadonlyMap<string, string>>(new Map());

  protected readonly columns = COLUMNS;
  protected readonly canWrite = computed(() => this.permissions.can('company_finance:write'));
  protected readonly empty = computed(
    () => this.pending().length === 0 && this.assigned().length === 0,
  );
  protected readonly toAssign = computed(() =>
    this.pending()
      .map((row) => ({ payerCompanyId: row.payerCompanyId, code: this.codeOf(row) }))
      .filter(({ code }) => code !== ''),
  );
  protected readonly hasProblem = computed(() =>
    this.pending().some((row) => this.problemOf(row) !== null),
  );
  protected readonly canAssign = computed(
    () => this.canWrite() && this.toAssign().length > 0 && !this.hasProblem() && !this.saving(),
  );

  /** Même entreprise ou même nom qu'un autre client : à regarder, sans rien retenir. */
  private readonly warnings = computed(() =>
    ledgerAccountWarnings({ pending: this.pending(), assigned: this.assigned() }, (row) =>
      this.codeOf(row),
    ),
  );
  protected readonly toCheck = computed(
    () =>
      this.toAssign().filter(({ payerCompanyId }) => this.warnings().has(payerCompanyId)).length,
  );
  protected readonly hasWarning = (row: PendingLedgerAccountView): boolean =>
    this.warnings().has(row.payerCompanyId);

  protected readonly rowKey = (row: PendingLedgerAccountView | AssignedLedgerAccountView): string =>
    row.payerCompanyId;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const view = await this.api.list();
      this.pending.set(view.pending);
      this.assigned.set(view.assigned);
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Les codes comptables sont illisibles.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected codeOf(row: PendingLedgerAccountView): string {
    return this.typed().get(row.payerCompanyId) ?? row.proposedCode ?? '';
  }

  protected setCode(row: PendingLedgerAccountView, value: string): void {
    this.typed.update((typed) =>
      new Map(typed).set(row.payerCompanyId, value.trim().toUpperCase()),
    );
    this.confirming.set(false);
  }

  /** Ce qui empêche de figer cette ligne ; `null` pour une ligne vide, laissée à plus tard. */
  protected problemOf(row: PendingLedgerAccountView): string | null {
    const code = this.codeOf(row);
    if (code === '') return null;
    if (!LEDGER_CODE_PATTERN.test(code)) return 'C- puis des lettres sans accent et des chiffres.';
    if (code.length > LEDGER_CODE_MAX_LENGTH) {
      return `Au plus ${String(LEDGER_CODE_MAX_LENGTH)} caractères.`;
    }
    const twice = this.pending().some(
      (other) => other.payerCompanyId !== row.payerCompanyId && this.codeOf(other) === code,
    );
    return twice || this.assigned().some((account) => account.code === code)
      ? 'Ce code est déjà celui d’un autre client.'
      : null;
  }

  protected warningsOf(row: PendingLedgerAccountView): readonly string[] {
    return this.warnings().get(row.payerCompanyId) ?? [];
  }

  protected async assign(): Promise<void> {
    if (!this.canAssign()) return;
    this.saving.set(true);
    this.gestureError.set(null);
    try {
      await sentOnce(this.intents, ASSIGN_INTENT, (intentKey) =>
        this.api.assign({ accounts: this.toAssign() }, intentKey),
      );
      this.typed.set(new Map());
      await this.load();
    } catch (caught) {
      this.gestureError.set(httpErrorMessage(caught, 'Les codes n’ont pas pu être figés.'));
    } finally {
      this.confirming.set(false);
      this.saving.set(false);
    }
  }

  protected async exportCsv(): Promise<void> {
    this.exporting.set(true);
    this.gestureError.set(null);
    try {
      saveBlob(await this.api.exportCsv(), 'codes-comptables.csv');
    } catch (caught) {
      this.gestureError.set(await blobRefusalMessage(caught));
    } finally {
      this.exporting.set(false);
    }
  }

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected pendingOf(row: PendingLedgerAccountView): PendingLedgerAccountView {
    return row;
  }

  protected assignedOf(row: AssignedLedgerAccountView): AssignedLedgerAccountView {
    return row;
  }
}
