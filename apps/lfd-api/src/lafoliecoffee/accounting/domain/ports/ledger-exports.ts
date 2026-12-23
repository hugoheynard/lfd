import type { LedgerExport } from "../entities/ledger-export.js";

/** Un fichier de l'historique, sans son contenu. */
export interface LedgerExportRecord {
  readonly id: string;
  readonly reference: string;
  readonly fileName: string;
  readonly legalEntityId: string;
  readonly createdAt: Date;
  readonly createdByStaffId: string;
  readonly pieceCount: number;
  readonly netTtcCents: number;
  readonly firstNumber: string;
  readonly lastNumber: string;
}

/** L'historique des fichiers, et ce qui est déjà parti. */
export abstract class LedgerExportsReader {
  /** Les pièces déjà dans un fichier, toutes sociétés. */
  abstract exportedInvoiceIds(): Promise<ReadonlySet<string>>;
  /** Les sociétés qui ont au moins un fichier. */
  abstract startedEntityIds(): Promise<ReadonlySet<string>>;
  /** Les fichiers, le plus récent d'abord. */
  abstract all(): Promise<readonly LedgerExportRecord[]>;
  /** Le fichier tel qu'il a été généré ; `null` si l'identifiant n'en désigne aucun. */
  abstract fileOf(
    exportId: string,
  ): Promise<{ readonly fileName: string; readonly csv: string } | null>;
}

/** Écrire un fichier : sous une transaction ouverte, une seule à la fois. */
export abstract class LedgerExportRepository {
  /**
   * Prend le verrou des exports jusqu'au COMMIT. À appeler avant de lire ce
   * qui reste à exporter : deux clics simultanés se suivent.
   */
  abstract lock(): Promise<void>;
  /** Le rang du prochain fichier de l'année. */
  abstract nextRank(year: number): Promise<number>;
  abstract save(ledgerExport: LedgerExport): Promise<void>;
}
