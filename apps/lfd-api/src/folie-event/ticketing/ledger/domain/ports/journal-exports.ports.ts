import type { JournalExport, JournalExportState } from "../journal-export.js";

/** Un fichier de l'historique, sans son contenu. */
export type JournalExportRecord = Omit<
  JournalExportState,
  "csv" | "pieces" | "purchaseAccounts"
> & {
  readonly pieceCount: number;
};

/** Le fichier gardé, à l'identique. */
export interface JournalExportFile {
  readonly legalEntityId: string;
  readonly fileName: string;
  readonly csv: string;
}

/**
 * Écrit un fichier sous le verrou de sa société. Un appel hors transaction
 * est refusé : le verrou, relâché aussitôt, ne protégerait rien.
 */
export abstract class JournalExportRepository {
  /** Le verrou de la société, tenu jusqu'à la fin de la transaction. */
  abstract lock(legalEntityId: string): Promise<void>;

  /** Le rang du prochain fichier de la société dans l'année. */
  abstract nextRank(legalEntityId: string, year: number): Promise<number>;

  /**
   * Le fichier, ses pièces et les comptes qu'il fixe aux commandes.
   *
   * @throws {LedgerPieceAlreadyExportedError} une pièce déjà partie.
   */
  abstract save(journalExport: JournalExport): Promise<void>;
}

/** Ce qui est déjà parti, et les fichiers gardés. */
export abstract class JournalExportsReader {
  /** Parmi ces pièces, celles déjà parties. */
  abstract exportedAmong(invoiceIds: readonly string[]): Promise<ReadonlySet<string>>;

  /** Les fichiers de ces sociétés, du plus récent au plus ancien. */
  abstract list(legalEntityIds: readonly string[]): Promise<readonly JournalExportRecord[]>;

  abstract fileOf(exportId: string): Promise<JournalExportFile | null>;
}

/** Les comptes déjà figés des commandes. */
export abstract class PurchaseLedgerAccounts {
  abstract of(purchaseIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
