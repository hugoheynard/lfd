import { NothingToExportError } from "../errors/ledger-export-errors.js";

/** Le rang s'écrit sur quatre chiffres, comme le plus petit des rangs lisibles. */
const RANK_WIDTH = 4;

/** Une pièce partie dans un fichier. */
export interface ExportedPiece {
  readonly invoiceId: string;
  readonly number: string;
  /** En positif pour une facture, en négatif pour un avoir. */
  readonly signedTtcCents: number;
}

export interface LedgerExportState {
  readonly id: string;
  readonly reference: string;
  readonly fileName: string;
  readonly legalEntityId: string;
  readonly createdAt: Date;
  readonly createdByStaffId: string;
  readonly netTtcCents: number;
  readonly firstNumber: string;
  readonly lastNumber: string;
  readonly csv: string;
  readonly pieces: readonly ExportedPiece[];
}

/** Ce qu'il faut pour générer un fichier. */
export interface LedgerExportDraft {
  readonly id: string;
  /** L'année du geste, à Paris, et le rang du fichier dans cette année. */
  readonly year: number;
  readonly rank: number;
  readonly legalEntityId: string;
  readonly entityName: string;
  readonly createdAt: Date;
  readonly createdByStaffId: string;
  /** Dans l'ordre des rangs. */
  readonly pieces: readonly ExportedPiece[];
  readonly csv: string;
}

/**
 * **Un fichier de l'export comptable**, généré et figé. Il n'a aucun geste
 * pour changer, s'annuler ou rendre ses pièces (Hugo, 2026-12-17) : c'est ce
 * qui garantit qu'une pièce ne part pas deux fois.
 */
export class LedgerExport {
  private constructor(private readonly state: LedgerExportState) {}

  /** @throws {NothingToExportError} aucun fichier vide : le cabinet n'a rien à importer. */
  static generate(draft: LedgerExportDraft): LedgerExport {
    const first = draft.pieces[0];
    const last = draft.pieces.at(-1);
    if (first === undefined || last === undefined) {
      throw new NothingToExportError(draft.entityName);
    }
    const reference = `VE3-${String(draft.year)}-${String(draft.rank).padStart(RANK_WIDTH, "0")}`;
    return new LedgerExport({
      id: draft.id,
      reference,
      fileName: `${reference}_${first.number}_${last.number}.csv`,
      legalEntityId: draft.legalEntityId,
      createdAt: draft.createdAt,
      createdByStaffId: draft.createdByStaffId,
      netTtcCents: draft.pieces.reduce((total, piece) => total + piece.signedTtcCents, 0),
      firstNumber: first.number,
      lastNumber: last.number,
      csv: draft.csv,
      pieces: draft.pieces,
    });
  }

  toState(): LedgerExportState {
    return this.state;
  }
}
