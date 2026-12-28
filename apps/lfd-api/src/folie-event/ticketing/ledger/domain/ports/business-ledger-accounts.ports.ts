import type { BusinessLedgerAccount } from "../business-ledger-account.js";

/** Le compte individuel d'une société acheteuse, posé une fois. */
export abstract class BusinessLedgerAccountRepository {
  abstract load(legalEntityId: string, siren: string): Promise<BusinessLedgerAccount | null>;

  /** @throws {BusinessAccountCodeTakenError} le code est déjà celui d'une autre société. */
  abstract open(account: BusinessLedgerAccount): Promise<void>;
}

/** Les comptes individuels d'une société émettrice, par SIREN. */
export abstract class BusinessLedgerCodes {
  abstract of(legalEntityId: string): Promise<ReadonlyMap<string, string>>;
}
