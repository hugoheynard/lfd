import type { LedgerAccount, LedgerCodeRegister } from "../entities/ledger-code-register.js";

/** Les codes figés, en lecture. */
export abstract class LedgerAccountsReader {
  /** Triés par code. */
  abstract all(): Promise<readonly LedgerAccount[]>;
}

/** Le registre des codes, en écriture. */
export abstract class LedgerCodeRegisterRepository {
  /**
   * Charge le registre sous un verrou unique, tenu jusqu'à la fin de la
   * transaction : deux validations simultanées se suivent, et la seconde voit
   * les codes de la première. À appeler sous `UnitOfWork.run`.
   */
  abstract loadForUpdate(): Promise<LedgerCodeRegister>;
  /** Écrit les inscriptions neuves ; le reste est immuable. */
  abstract save(register: LedgerCodeRegister, by: { staffId: string; at: Date }): Promise<void>;
}
