import type { LedgerPiece } from "../../../invoicing/channels/readings/index.js";
import { AppError } from "../../../platform/shared/errors/app-error.js";
import {
  LedgerActivityMissingError,
  LedgerPieceUnclassifiedError,
  MissingLedgerCodeError,
  SundryCustomersLedgerCodeMissingError,
} from "../domain/errors/ledger-export-errors.js";
import type { RateAccount } from "../domain/services/ledger-accounts.js";
import { LEDGER_CHANNELS, cardAccountsChannel } from "../domain/services/ledger-channel.js";
import { ledgerCsv } from "../domain/services/ledger-csv.js";
import {
  documentEntries,
  type LedgerDocument,
  type LedgerLine,
} from "../domain/services/ledger-entries.js";
import {
  BTOB_SALES_ACTIVITY_ID,
  UNCLASSIFIED_ACTIVITY_ID,
  type AccountingActivity,
} from "../manual-invoicing/domain/entities/accounting-activity.js";

/** `381` : un avoir (UNTDID 1001). */
const CREDIT_NOTE = "381";

/** Ce que l'export sait des pièces d'une société, lu avant d'écrire une ligne. */
export interface LedgerExportFacts {
  /** La raison sociale de la société émettrice, pour les refus. */
  readonly entityName: string;
  /** Le code figé de chaque payeur — société ou ponctuel `own`. */
  readonly codes: ReadonlyMap<string, string>;
  /** Les ponctuels « clients divers ». */
  readonly sundryPayers: ReadonlySet<string>;
  /** Le code « clients divers » de la société ; `null` s'il n'est pas réglé. */
  readonly sundryCode: string | null;
  /** L'activité de chaque pièce libre ; une pièce absente est une pièce de bons. */
  readonly pieceActivities: ReadonlyMap<string, string>;
  readonly activities: ReadonlyMap<string, AccountingActivity>;
  /** Les comptes qui ont encaissé chaque facture acquittée par carte. */
  readonly cardAccounts: ReadonlyMap<string, readonly string[]>;
}

/** Une pièce prête, avec ses écritures. */
export interface ReadyLedgerPiece {
  readonly piece: LedgerPiece;
  readonly lines: readonly LedgerLine[];
}

/** Une pièce qui ne peut pas partir, et pourquoi. */
export interface BlockedLedgerPiece {
  readonly piece: LedgerPiece;
  readonly reason: AppError;
}

export interface LedgerTriage {
  readonly ready: readonly ReadyLedgerPiece[];
  readonly blocked: readonly BlockedLedgerPiece[];
}

/**
 * Trie les pièces : celles dont l'écriture se fait, et celles qui restent à
 * exporter, chacune avec l'erreur qui la retient. Une erreur qui n'est pas la
 * nôtre remonte : elle ne dit rien de la pièce.
 */
export function triageLedgerPieces(
  pieces: readonly LedgerPiece[],
  facts: LedgerExportFacts,
): LedgerTriage {
  const ready: ReadyLedgerPiece[] = [];
  const blocked: BlockedLedgerPiece[] = [];
  for (const piece of pieces) {
    try {
      const lines = documentEntries(ledgerDocumentOf(piece, facts));
      // Le fichier refuse un jour illisible : le savoir ici, pièce par pièce.
      ledgerCsv(lines);
      ready.push({ piece, lines });
    } catch (reason) {
      if (!(reason instanceof AppError)) {
        throw reason;
      }
      blocked.push({ piece, reason });
    }
  }
  return { ready, blocked };
}

/**
 * Le compte du client : son code figé, jamais recalculé du nom. Un ponctuel
 * « clients divers » prend le code commun de la société
 * (`plan-facture-libre.md`, § 2.8, § 2.10).
 */
function customerAccountOf(piece: LedgerPiece, facts: LedgerExportFacts): string {
  const own = facts.codes.get(piece.payerCompanyId);
  if (own !== undefined) {
    return own;
  }
  if (!facts.sundryPayers.has(piece.payerCompanyId)) {
    throw new MissingLedgerCodeError(piece.buyerName);
  }
  if (facts.sundryCode === null) {
    throw new SundryCustomersLedgerCodeMissingError(facts.entityName);
  }
  return facts.sundryCode;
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

/**
 * Le canal de la pièce ; un avoir a celui de la facture qu'il corrige. Une
 * facture acquittée dont aucun paiement n'est connu laisse la colonne vide.
 */
function channelOf({ settlement }: LedgerPiece, facts: LedgerExportFacts): string {
  switch (settlement.means) {
    case "card_paid":
      return cardAccountsChannel(facts.cardAccounts.get(settlement.invoiceId) ?? []);
    case "card_due":
      return LEDGER_CHANNELS.payLink;
    case "direct_debit":
      return LEDGER_CHANNELS.directDebit;
    case "bank_transfer":
      return LEDGER_CHANNELS.bankTransfer;
    case "none":
      return LEDGER_CHANNELS.none;
    default: {
      const unknown: never = settlement.means;
      return unknown;
    }
  }
}

function ledgerDocumentOf(piece: LedgerPiece, facts: LedgerExportFacts): LedgerDocument {
  // Avant le code du client : un code manquant arrête l'export entier, et cette
  // pièce ne partirait pas même avec lui.
  if (facts.pieceActivities.get(piece.id) === UNCLASSIFIED_ACTIVITY_ID) {
    throw new LedgerPieceUnclassifiedError(piece.number);
  }
  return {
    customerAccount: customerAccountOf(piece, facts),
    kind: piece.type === CREDIT_NOTE ? "credit_note" : "invoice",
    number: piece.number,
    issuedOn: piece.issuedOn,
    label: piece.buyerName,
    channel: channelOf(piece, facts),
    totalHtCents: piece.totalHtCents,
    totalVatCents: piece.totalVatCents,
    totalTtcCents: piece.totalTtcCents,
    categories: piece.vatShares.map((share) => ({
      ratePercent: share.rate,
      taxableBaseCents: share.taxableBaseCents,
      vatCents: share.vatCents,
    })),
    salesAccounts: salesAccountsOf(piece, facts),
  };
}
