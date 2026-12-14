/**
 * **Le verrou des réglages qui font relire une correction** — la validation
 * à quatre yeux et « Le pointage retient la facture ». Les deux ne
 * s'éteignent jamais ensemble : chacun se lit et s'écrit sous ce verrou, pour
 * que deux écrans n'éteignent pas l'un et l'autre en même temps.
 */
export abstract class AccountingSettingsLock {
  /**
   * Pris dans l'unité de travail de l'appelant, relâché à sa fin.
   *
   * @throws {SettingsLockOutsideTransactionError} hors d'une unité de travail.
   */
  abstract hold(): Promise<void>;
}
