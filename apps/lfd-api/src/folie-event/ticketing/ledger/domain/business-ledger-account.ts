import { ledgerCode } from "./ledger-codes.js";
import {
  BusinessAccountAlreadyOpenError,
  BusinessAccountIsCommonError,
  InvalidLedgerSirenError,
} from "./ledger-errors.js";

const SIREN = /^\d{9}$/u;

export interface BusinessLedgerAccountState {
  readonly legalEntityId: string;
  readonly siren: string;
  readonly code: string;
  readonly openedAt: Date;
  readonly openedByStaffId: string;
}

/** Les comptes communs de la société, qu'un compte individuel ne peut pas prendre. */
export interface CommonAccounts {
  readonly personAccount: string;
  readonly businessAccount: string;
}

/**
 * **Le compte individuel d'une société acheteuse** (`plan-e5.md`, § 12.7) :
 * posé une fois, il ne change plus — un compte qui change rendrait deux
 * fichiers incohérents. Il ne vaut que pour les pièces des fichiers suivants.
 */
export class BusinessLedgerAccount {
  private constructor(private readonly state: BusinessLedgerAccountState) {}

  /**
   * @throws {InvalidLedgerSirenError}
   * @throws {InvalidLedgerCodeError}
   * @throws {BusinessAccountIsCommonError} le code est celui d'un compte commun.
   */
  static open(state: BusinessLedgerAccountState, common: CommonAccounts): BusinessLedgerAccount {
    if (!SIREN.test(state.siren)) {
      throw new InvalidLedgerSirenError(state.siren);
    }
    const code = ledgerCode("Le compte de la société", state.code);
    if (code === common.personAccount || code === common.businessAccount) {
      throw new BusinessAccountIsCommonError(code);
    }
    return new BusinessLedgerAccount({ ...state, code });
  }

  static restore(state: BusinessLedgerAccountState): BusinessLedgerAccount {
    return new BusinessLedgerAccount(state);
  }

  /**
   * Redemander le même compte ne change rien ; un autre est refusé.
   *
   * @throws {BusinessAccountAlreadyOpenError}
   */
  confirm(code: string): void {
    if (code !== this.state.code) {
      throw new BusinessAccountAlreadyOpenError(this.state.siren, this.state.code);
    }
  }

  toState(): BusinessLedgerAccountState {
    return this.state;
  }
}
