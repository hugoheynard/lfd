import type { LedgerPiece } from "../../../invoicing/channels/readings/index.js";
import {
  LedgerActivityMissingError,
  MissingLedgerCodesError,
} from "../domain/errors/ledger-export-errors.js";
import type { RateAccount } from "../domain/services/ledger-accounts.js";
import type { LedgerDocument } from "../domain/services/ledger-entries.js";
import {
  BTOB_SALES_ACTIVITY_ID,
  type AccountingActivity,
} from "../manual-invoicing/domain/entities/accounting-activity.js";

/** `381` : un avoir (UNTDID 1001). */
const CREDIT_NOTE = "381";

/** Ce que l'export sait des pièces du mois, lu avant d'écrire une ligne. */
export interface LedgerExportFacts {
  /** Le code figé de chaque payeur — société ou ponctuel `own`. */
  readonly codes: ReadonlyMap<string, string>;
  /** Les ponctuels « clients divers » du mois. */
  readonly sundryPayers: ReadonlySet<string>;
  /** Le code « clients divers » de la société ; `null` s'il n'y en a pas besoin. */
  readonly sundryCode: string | null;
  /** L'activité de chaque pièce libre ; une pièce absente est une pièce de bons. */
  readonly pieceActivities: ReadonlyMap<string, string>;
  readonly activities: ReadonlyMap<string, AccountingActivity>;
}

/**
 * Les pièces, chacune sous le code de son payeur — jamais recalculé du nom —
 * et sous les comptes de produit de son activité en vigueur à son jour
 * d'émission (`plan-facture-libre.md`, § 2.8, § 2.10). Un ponctuel « clients
 * divers » prend le code commun de la société.
 *
 * @throws {MissingLedgerCodesError} des payeurs sans code, nommés.
 * @throws {LedgerActivityMissingError} l'activité d'une pièce est introuvable.
 */
export function ledgerDocuments(
  pieces: readonly LedgerPiece[],
  facts: LedgerExportFacts,
): readonly LedgerDocument[] {
  const missing = new Map<string, string>();
  const documents = pieces.flatMap((piece) => {
    const code =
      facts.codes.get(piece.payerCompanyId) ??
      (facts.sundryPayers.has(piece.payerCompanyId) ? facts.sundryCode : null);
    if (code === null) {
      missing.set(piece.payerCompanyId, piece.buyerName);
      return [];
    }
    return [ledgerDocumentOf(piece, code, salesAccountsOf(piece, facts))];
  });
  if (missing.size > 0) {
    throw new MissingLedgerCodesError([...missing.values()]);
  }
  return documents;
}

/** Les comptes de produit de la pièce : ceux de son activité, à son jour d'émission. */
function salesAccountsOf(piece: LedgerPiece, facts: LedgerExportFacts): readonly RateAccount[] {
  const activityId = facts.pieceActivities.get(piece.id) ?? BTOB_SALES_ACTIVITY_ID;
  const activity = facts.activities.get(activityId);
  if (activity === undefined) {
    throw new LedgerActivityMissingError(activityId);
  }
  return piece.vatShares.flatMap((share) => {
    const account = activity.accountFor(share.rate, piece.issuedOn);
    return account === null ? [] : [{ ratePercent: share.rate, account }];
  });
}

function ledgerDocumentOf(
  piece: LedgerPiece,
  customerAccount: string,
  salesAccounts: readonly RateAccount[],
): LedgerDocument {
  return {
    customerAccount,
    kind: piece.type === CREDIT_NOTE ? "credit_note" : "invoice",
    number: piece.number,
    issuedOn: piece.issuedOn,
    buyerName: piece.buyerName,
    totalHtCents: piece.totalHtCents,
    totalVatCents: piece.totalVatCents,
    totalTtcCents: piece.totalTtcCents,
    categories: piece.vatShares.map((share) => ({
      ratePercent: share.rate,
      taxableBaseCents: share.taxableBaseCents,
      vatCents: share.vatCents,
    })),
    salesAccounts,
  };
}
