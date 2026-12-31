import {
  isDeadBatchStatus,
  type CollectionBatchStatus,
} from "../entities/collection-batch-status.js";
import { isTransferOverdue } from "./transfer-arrears.js";

/**
 * **Le statut de règlement d'une facture, vu par le client** (plan
 * `documentation/comptabilite/facturation/plan-page-mes-factures.md`, §7.1).
 *
 * DÉRIVÉ à la lecture : aucune colonne ne le range, rien ne l'écrit. La table
 * est TOTALE et ORDONNÉE — la première règle qui s'applique gagne :
 *
 * 1. un avoir n'a pas de statut ;
 * 1 bis. une facture rien à payer (total nul, plan des commandes à zéro,
 *    § 2.4) : « rien à régler » dès l'émission, sans date — ni lot, ni
 *    virement, ni relance ;
 * 2. payée par carte → acquittée ;
 * 2 bis. à payer par carte sur son lien (48 sans déjà payé,
 *    `plan-facture-payee-par-lien.md`, § 5.3) : réglée dès que son lien l'a
 *    payée (le jour du règlement), sinon « à payer par carte », puis « en
 *    retard » le lendemain de l'échéance — la règle de la page du lien. Le
 *    lien n'expire pas : en retard, elle reste payable ;
 * 2 ter. au virement (`le-paiement-par-virement.md`, V7, V8) :
 *    réglée dès qu'un virement reçu la règle (le jour de réception), sinon
 *    « virement attendu », puis « en retard » dès le premier jour ouvré qui
 *    suit l'échéance (`transferOverdueFrom`) ;
 * 2 quater. au prélèvement, mais un virement reçu l'a réglée (son payeur est
 *    passé au virement depuis) : réglée, le jour de réception ;
 * 3. sa DERNIÈRE ligne de prélèvement dans un lot non annulé (par instant de
 *    constitution — un lot annulé relâche ses factures) dit l'état : lot
 *    constitué, déposé, ou le retour de la banque et ce que l'équipe en a fait
 *    — sauf représentée puis BLOQUÉE : elle suit la règle 4 ;
 * 4. aucune ligne : prélèvement prévu à l'échéance — sauf facture BLOQUÉE,
 *    « en cours de traitement ».
 *
 * Pas de prélèvement partiel : une facture est encaissée entière ou pas, et
 * un rejet porte sur toute la ligne, donc sur toutes ses factures.
 */

export type InvoiceSettlementStatus =
  | "card_paid"
  | "collection_planned"
  | "collected"
  | "collection_rejected"
  | "recollection_planned"
  | "settled"
  | "closed"
  | "processing"
  | "transfer_expected"
  | "transfer_overdue"
  | "card_expected"
  | "card_overdue"
  | "nothing_due";

/** L'état d'un lot tel que la ligne le voit. */
export type DebitBatchStatus = CollectionBatchStatus;

/** Ce que l'équipe a décidé du retour de la banque. */
export type DebitReturnResolution = "pending" | "represented" | "settled_otherwise" | "written_off";

/** Une ligne de prélèvement qui porte la facture. Jours en `AAAA-MM-JJ`. */
export interface InvoiceDebitFact {
  readonly batchId: string;
  readonly batchStatus: DebitBatchStatus;
  readonly constitutedAt: Date;
  /** L'échéance figée du lot ; `null` pour un lot d'avant le 2026-10-08. */
  readonly requestedCollectionDay: string | null;
  /** Le jour annoncé par l'avis de la ligne — le repli des lots anciens. */
  readonly noticeCollectionDay: string | null;
  readonly returnResolution: DebitReturnResolution | null;
  readonly returnedOn: string | null;
  /** Les factures de la ligne, celle-ci comprise. */
  readonly invoiceCountOnDebit: number;
}

/** Tout ce qu'il faut pour dire le statut d'une pièce. */
export interface InvoiceSettlementFacts {
  readonly isCreditNote: boolean;
  /** Rien à payer : son total est nul, elle n'a ni échéance ni moyen. */
  readonly nothingDue: boolean;
  /** Une facture libre au prélèvement qu'un avoir total a annulée. */
  readonly creditedInFull?: boolean;
  readonly paidOn: string | null;
  readonly dueOn: string | null;
  readonly debits: readonly InvoiceDebitFact[];
  /**
   * Un de ses bons n'attend plus d'être prélevé normalement : écarté d'un
   * lot, réglé autrement, annulé… — l'équipe doit décider (Q-E).
   */
  readonly blocked: boolean;
  /** Son moyen figé est le virement (code 58). */
  readonly paidByTransfer: boolean;
  /** Le jour de réception du virement qui la règle ; `null` tant qu'aucun. */
  readonly transferReceivedOn: string | null;
  /**
   * À payer par carte sur son lien (48 sans déjà payé) : `settledOn` est le
   * jour (Paris) où son lien l'a réglée, `null` tant qu'il ne l'a pas fait.
   * Absent : une facture d'un autre moyen.
   */
  readonly cardLink?: { readonly settledOn: string | null };
  /** Le jour de Paris où l'on lit — juge le retard d'un virement ou d'une carte. */
  readonly today: string;
}

export interface InvoiceSettlement {
  readonly status: InvoiceSettlementStatus;
  readonly date: string | null;
  readonly otherInvoicesOnDebit: number;
}

/** Le statut d'une pièce ; `null` pour un avoir. */
export function settlementOf(facts: InvoiceSettlementFacts): InvoiceSettlement | null {
  if (facts.isCreditNote) {
    return null;
  }
  if (facts.nothingDue) {
    return settlement("nothing_due", null, 0);
  }
  if (facts.paidOn !== null) {
    return settlement("card_paid", facts.paidOn, 0);
  }
  if (facts.cardLink !== undefined) {
    return cardLinkSettlement(facts.cardLink.settledOn, facts);
  }
  if (facts.paidByTransfer) {
    return transferSettlement(facts);
  }
  if (facts.transferReceivedOn !== null) {
    return settlement("settled", facts.transferReceivedOn, 0);
  }
  const debit = latestLiveDebit(facts.debits);
  // Représentée, puis réglée autrement ou écartée : plus aucun prélèvement à annoncer.
  const credited = facts.creditedInFull === true;
  const stillAnnounced = debit?.returnResolution !== "represented" || (!facts.blocked && !credited);
  if (debit !== null && stillAnnounced) {
    return debitSettlement(debit);
  }
  // Après le débit : une facture prélevée PUIS créditée a bien été payée.
  if (credited) {
    return settlement("nothing_due", null, 0);
  }
  return facts.blocked
    ? settlement("processing", null, 0)
    : settlement("collection_planned", facts.dueOn, 0);
}

/** Une facture à payer par carte ne passe par aucun lot : son lien l'a réglée, ou l'échéance. */
function cardLinkSettlement(
  settledOn: string | null,
  facts: InvoiceSettlementFacts,
): InvoiceSettlement {
  if (settledOn !== null) {
    return settlement("settled", settledOn, 0);
  }
  const overdue = facts.dueOn !== null && facts.dueOn < facts.today;
  return settlement(overdue ? "card_overdue" : "card_expected", facts.dueOn, 0);
}

/** Une facture au virement ne passe par aucun lot : le virement reçu, ou l'échéance. */
function transferSettlement(facts: InvoiceSettlementFacts): InvoiceSettlement {
  if (facts.transferReceivedOn !== null) {
    return settlement("settled", facts.transferReceivedOn, 0);
  }
  const overdue = facts.dueOn !== null && isTransferOverdue(facts.dueOn, facts.today);
  return settlement(overdue ? "transfer_overdue" : "transfer_expected", facts.dueOn, 0);
}

/** La dernière ligne d'un lot vivant (ni annulé, ni rejeté par la banque) ; à instant égal, le plus grand id (ULID). */
function latestLiveDebit(debits: readonly InvoiceDebitFact[]): InvoiceDebitFact | null {
  let latest: InvoiceDebitFact | null = null;
  for (const debit of debits) {
    if (!isDeadBatchStatus(debit.batchStatus) && (latest === null || isLater(debit, latest))) {
      latest = debit;
    }
  }
  return latest;
}

function isLater(candidate: InvoiceDebitFact, current: InvoiceDebitFact): boolean {
  const delta = candidate.constitutedAt.getTime() - current.constitutedAt.getTime();
  return delta !== 0 ? delta > 0 : candidate.batchId > current.batchId;
}

function debitSettlement(debit: InvoiceDebitFact): InvoiceSettlement {
  const others = Math.max(debit.invoiceCountOnDebit - 1, 0);
  const day = debit.requestedCollectionDay ?? debit.noticeCollectionDay;
  switch (debit.returnResolution) {
    case "pending":
      return settlement("collection_rejected", debit.returnedOn, others);
    case "represented":
      return settlement("recollection_planned", null, others);
    case "settled_otherwise":
      return settlement("settled", null, others);
    case "written_off":
      return settlement("closed", null, others);
    case null:
      return debit.batchStatus === "deposited"
        ? settlement("collected", day, others)
        : settlement("collection_planned", day, others);
  }
}

function settlement(
  status: InvoiceSettlementStatus,
  date: string | null,
  otherInvoicesOnDebit: number,
): InvoiceSettlement {
  return { status, date, otherInvoicesOnDebit };
}
