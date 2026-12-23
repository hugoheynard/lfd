import { customerAccountOf } from "./customer-account.js";
import { journalChannel } from "./journal-channel.js";
import { journalWriting } from "./journal-entries.js";
import type { JournalLine, JournalPiece } from "./journal-piece.js";
import type { LedgerSettingsDraft } from "./ledger-settings.js";

/** Une pièce prête : son compte et ses lignes. */
export interface ReadyPiece {
  readonly piece: JournalPiece;
  readonly account: string;
  readonly lines: readonly JournalLine[];
}

/** Une pièce retenue, et pourquoi, dans des mots qui disent le geste. */
export interface BlockedPiece {
  readonly piece: JournalPiece;
  readonly reasons: readonly string[];
}

/** Le compte qu'une commande reçoit avec ce fichier, pour toujours. */
export interface PurchaseAccount {
  readonly purchaseId: string;
  readonly account: string;
}

export interface JournalTriage {
  readonly ready: readonly ReadyPiece[];
  readonly blocked: readonly BlockedPiece[];
  /** Les commandes qui n'avaient pas encore de compte, une fois chacune. */
  readonly newPurchaseAccounts: readonly PurchaseAccount[];
}

export interface TriageFacts {
  readonly entityName: string;
  /** `null` : la société n'est pas réglée, tout est retenu. */
  readonly settings: LedgerSettingsDraft | null;
  readonly businessCodes: ReadonlyMap<string, string>;
  readonly purchaseAccounts: ReadonlyMap<string, string>;
  /** Par commande, les comptes qui ont encaissé sa carte ; absente si aucun n'est connu. */
  readonly cardAccounts: ReadonlyMap<string, readonly string[]>;
}

/**
 * **Ce qui peut partir, et ce qui est retenu** — dans l'ordre des rangs. Une
 * pièce retenue ne bloque pas les autres. La première pièce prête d'une
 * commande lui fixe son compte : les suivantes du même fichier le suivent.
 */
export function triageJournal(pieces: readonly JournalPiece[], facts: TriageFacts): JournalTriage {
  const { settings } = facts;
  if (settings === null) {
    const reason = `Le journal de ${facts.entityName} n'est pas réglé : posez son code et ses comptes dans les réglages du journal.`;
    return {
      ready: [],
      blocked: pieces.map((piece) => ({ piece, reasons: [reason] })),
      newPurchaseAccounts: [],
    };
  }
  const purchaseAccounts = new Map(facts.purchaseAccounts);
  const ready: ReadyPiece[] = [];
  const blocked: BlockedPiece[] = [];
  const fixed: PurchaseAccount[] = [];
  for (const piece of pieces) {
    const account = customerAccountOf(piece, {
      ...settings,
      businessCodes: facts.businessCodes,
      purchaseAccounts,
    });
    const writing = journalWriting(
      piece,
      {
        ...settings,
        customerAccount: account,
        channel: journalChannel(piece, facts.cardAccounts.get(piece.purchaseId) ?? []),
      },
      facts.entityName,
    );
    if ("reasons" in writing) {
      blocked.push({ piece, reasons: writing.reasons });
      continue;
    }
    ready.push({ piece, account, lines: writing.lines });
    if (!purchaseAccounts.has(piece.purchaseId)) {
      purchaseAccounts.set(piece.purchaseId, account);
      fixed.push({ purchaseId: piece.purchaseId, account });
    }
  }
  return { ready, blocked, newPurchaseAccounts: fixed };
}
