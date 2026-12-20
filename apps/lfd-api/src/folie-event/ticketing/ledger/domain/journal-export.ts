import { NothingToJournalError } from "./ledger-errors.js";
import type { PurchaseAccount } from "./journal-triage.js";

/** Le rang s'écrit sur quatre chiffres. */
const RANK_WIDTH = 4;

/** Une pièce partie dans un fichier. */
export interface JournalExportPiece {
  readonly invoiceId: string;
  readonly number: string;
  /** En positif pour une facture, en négatif pour un avoir. */
  readonly signedTtcCents: number;
}

export interface JournalExportState {
  readonly id: string;
  readonly reference: string;
  readonly fileName: string;
  readonly legalEntityId: string;
  readonly journalCode: string;
  readonly createdAt: Date;
  readonly createdByStaffId: string;
  readonly netTtcCents: number;
  readonly firstNumber: string;
  readonly lastNumber: string;
  readonly csv: string;
  readonly pieces: readonly JournalExportPiece[];
  /** Les commandes qui reçoivent leur compte avec ce fichier. */
  readonly purchaseAccounts: readonly PurchaseAccount[];
}

/** Ce qu'il faut pour générer un fichier. */
export interface JournalExportDraft {
  readonly id: string;
  /** L'année du geste, à Paris, et le rang du fichier de la société dans cette année. */
  readonly year: number;
  readonly rank: number;
  readonly legalEntityId: string;
  readonly entityName: string;
  readonly journalCode: string;
  readonly createdAt: Date;
  readonly createdByStaffId: string;
  /** Dans l'ordre des rangs. */
  readonly pieces: readonly JournalExportPiece[];
  readonly purchaseAccounts: readonly PurchaseAccount[];
  readonly csv: string;
}

/**
 * **Un fichier du journal des ventes de la billetterie**, généré et figé
 * (`plan-e5.md`, § 12.7). Il n'a aucun geste pour changer ni rendre ses
 * pièces : c'est ce qui garantit qu'une pièce ne part qu'une fois. Référence
 * `<journal>-<année>-<rang>`, nom `<référence>_<première>_<dernière>.csv`.
 */
export class JournalExport {
  private constructor(private readonly state: JournalExportState) {}

  /** @throws {NothingToJournalError} aucun fichier vide. */
  static generate(draft: JournalExportDraft): JournalExport {
    const first = draft.pieces[0];
    const last = draft.pieces.at(-1);
    if (first === undefined || last === undefined) {
      throw new NothingToJournalError(draft.entityName);
    }
    const reference = `${draft.journalCode}-${String(draft.year)}-${String(draft.rank).padStart(RANK_WIDTH, "0")}`;
    return new JournalExport({
      id: draft.id,
      reference,
      fileName: `${reference}_${first.number}_${last.number}.csv`,
      legalEntityId: draft.legalEntityId,
      journalCode: draft.journalCode,
      createdAt: draft.createdAt,
      createdByStaffId: draft.createdByStaffId,
      netTtcCents: draft.pieces.reduce((total, piece) => total + piece.signedTtcCents, 0),
      firstNumber: first.number,
      lastNumber: last.number,
      csv: draft.csv,
      pieces: draft.pieces,
      purchaseAccounts: draft.purchaseAccounts,
    });
  }

  toState(): JournalExportState {
    return this.state;
  }
}
