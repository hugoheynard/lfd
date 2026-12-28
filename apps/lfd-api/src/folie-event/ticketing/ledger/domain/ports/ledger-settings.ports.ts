import type { LedgerSettings, LedgerSettingsState } from "../ledger-settings.js";

/** Les réglages d'une société, chargés pour être changés, puis gardés. */
export abstract class LedgerSettingsRepository {
  abstract load(legalEntityId: string): Promise<LedgerSettings | null>;

  /** @throws {LedgerJournalTakenError} le code du journal est celui d'une autre société. */
  abstract save(settings: LedgerSettings): Promise<void>;
}

/** Les réglages d'une société, à lire. */
export abstract class LedgerSettingsReader {
  abstract of(legalEntityId: string): Promise<LedgerSettingsState | null>;
}
