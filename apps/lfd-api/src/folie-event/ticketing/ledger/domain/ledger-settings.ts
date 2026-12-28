import {
  COMMERCE_JOURNAL_CODE,
  ledgerCode,
  rateAccounts,
  type RateAccount,
} from "./ledger-codes.js";
import {
  CommerceJournalCodeError,
  LedgerJournalFrozenError,
  SameCustomerAccountsError,
} from "./ledger-errors.js";

/** Ce que l'équipe pose. */
export interface LedgerSettingsDraft {
  readonly journalCode: string;
  readonly personAccount: string;
  readonly businessAccount: string;
  readonly salesAccounts: readonly RateAccount[];
  readonly vatAccounts: readonly RateAccount[];
}

export interface LedgerSettingsState extends LedgerSettingsDraft {
  readonly legalEntityId: string;
  /** Un fichier existe pour la société : le code du journal ne change plus. */
  readonly journalLocked: boolean;
  readonly updatedAt: Date;
  readonly updatedByStaffId: string;
}

/** Qui pose, et quand. */
export interface LedgerSettingsAuthor {
  readonly staffId: string;
  readonly at: Date;
}

/**
 * **Les réglages du journal des ventes d'une société** (`plan-e5.md`,
 * § 12.7) : le code du journal, les comptes clients communs, les comptes de
 * vente et de TVA par taux. Aucun défaut pour le journal : un code inventé
 * finirait chez le cabinet. Le journal se fige au premier fichier.
 */
export class LedgerSettings {
  private constructor(private readonly state: LedgerSettingsState) {}

  /** Les premiers réglages d'une société. */
  static define(
    legalEntityId: string,
    draft: LedgerSettingsDraft,
    author: LedgerSettingsAuthor,
  ): LedgerSettings {
    return new LedgerSettings({
      legalEntityId,
      journalLocked: false,
      ...validated(draft),
      updatedAt: author.at,
      updatedByStaffId: author.staffId,
    });
  }

  /** Relu de la base : les codes revalident. */
  static restore(state: LedgerSettingsState): LedgerSettings {
    return new LedgerSettings({ ...state, ...validated(state) });
  }

  /**
   * Pose de nouveaux réglages.
   *
   * @throws {LedgerJournalFrozenError} le journal change après un premier fichier.
   */
  revise(draft: LedgerSettingsDraft, author: LedgerSettingsAuthor): LedgerSettings {
    if (this.state.journalLocked && draft.journalCode !== this.state.journalCode) {
      throw new LedgerJournalFrozenError(this.state.journalCode);
    }
    return new LedgerSettings({
      ...this.state,
      ...validated(draft),
      updatedAt: author.at,
      updatedByStaffId: author.staffId,
    });
  }

  toState(): LedgerSettingsState {
    return this.state;
  }
}

/**
 * @throws {InvalidLedgerCodeError}
 * @throws {CommerceJournalCodeError}
 * @throws {SameCustomerAccountsError}
 * @throws {DuplicateLedgerRateError}
 * @throws {InvalidLedgerRateError}
 */
function validated(draft: LedgerSettingsDraft): LedgerSettingsDraft {
  const journalCode = ledgerCode("Le code du journal", draft.journalCode);
  if (journalCode === COMMERCE_JOURNAL_CODE) {
    throw new CommerceJournalCodeError(journalCode);
  }
  const personAccount = ledgerCode("Le compte des particuliers", draft.personAccount);
  const businessAccount = ledgerCode("Le compte des sociétés", draft.businessAccount);
  if (personAccount === businessAccount) {
    throw new SameCustomerAccountsError(personAccount);
  }
  return {
    journalCode,
    personAccount,
    businessAccount,
    salesAccounts: rateAccounts("comptes de vente", draft.salesAccounts),
    vatAccounts: rateAccounts("comptes de TVA", draft.vatAccounts),
  };
}
