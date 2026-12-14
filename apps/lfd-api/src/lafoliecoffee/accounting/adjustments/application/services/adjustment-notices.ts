import {
  BUSINESS_TIME_ZONE,
  type AdjustmentProposalGesture,
  type StopAdjustmentOutcome,
} from "@lfd/contracts";

import type { AccountingAdjustment } from "../../domain/entities/accounting-adjustment.js";
import type { AdjustmentReason } from "../../domain/value-objects/adjustment-reason.js";
import type { SelfApprovalReason } from "../../domain/value-objects/self-approval-ground.js";
import type { AdjustmentBatchNotice, AdjustmentNotice } from "./adjustment-bell.js";

/**
 * **Les mots de la cloche des rattrapages**, un par geste — la cloche les
 * porte sans les lire (`AdjustmentBell`).
 */

const LONG_MOMENT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: BUSINESS_TIME_ZONE,
});

/** Un retrait rattrapé, tel que la cloche le dit. */
export interface RecordedHandoverFacts {
  readonly adjustment: AccountingAdjustment;
  /** Le numéro de la commande, gravé par le retrait. */
  readonly reference: string;
  /** L'instant retenu pour le retrait. */
  readonly handedOverAt: Date;
  /** Faux : l'heure n'était pas connue, le retrait est daté de l'enregistrement. */
  readonly timeKnown: boolean;
}

/** « Enregistrer le retrait » (P3). */
export function recordedHandoverNotice(facts: RecordedHandoverFacts): AdjustmentNotice {
  const time = facts.timeKnown
    ? `retiré le ${LONG_MOMENT.format(facts.handedOverAt)}`
    : `heure non connue, enregistré le ${LONG_MOMENT.format(facts.handedOverAt)}`;
  return {
    adjustment: facts.adjustment,
    subject: `Rattrapage : retrait de ${facts.reference} enregistré après coup`,
    bodyBy: (author) =>
      `${author} a enregistré le retrait de ${facts.reference} (${time}). Motif : ${facts.adjustment.reason.describe()}.`,
  };
}

/** Un lot de retraits rattrapés, tel que la cloche le dit. */
export interface RecordedHandoverBatchFacts {
  readonly staffUserId: string;
  /** La clé d'intention de l'appel groupé. */
  readonly batchKey: string;
  readonly occurredAt: Date;
  readonly reason: AdjustmentReason;
  /** Les commandes enregistrées, nommées par leur numéro, dans l'ordre reçu. */
  readonly references: readonly string[];
}

/** Au-delà, la notice d'un lot dit « et N autres ». */
const BATCH_NAMED_REFERENCES = 5;

/** « Enregistrer le retrait » de plusieurs commandes : une notice pour l'appel. */
export function recordedHandoverBatchNotice(
  facts: RecordedHandoverBatchFacts,
): AdjustmentBatchNotice {
  const count = facts.references.length;
  const retraits = count === 1 ? "1 retrait" : `${String(count)} retraits`;
  return {
    staffUserId: facts.staffUserId,
    batchKey: facts.batchKey,
    occurredAt: facts.occurredAt,
    subject: `Rattrapage : ${retraits} enregistré${count === 1 ? "" : "s"} après coup`,
    bodyBy: (author) =>
      `${author} a enregistré après coup ${retraits} : ${namedReferences(facts.references)}. Motif : ${facts.reason.describe()}.`,
  };
}

/** Les cinq premiers numéros, puis « et N autres ». */
function namedReferences(references: readonly string[]): string {
  const named = references.slice(0, BATCH_NAMED_REFERENCES).join(", ");
  const rest = references.length - BATCH_NAMED_REFERENCES;
  if (rest <= 0) {
    return named;
  }
  return `${named} et ${rest === 1 ? "1 autre" : `${String(rest)} autres`}`;
}

/** Un arrêt constaté, tel que la cloche le dit. */
export interface ResolvedStopFacts {
  readonly adjustment: AccountingAdjustment;
  /** Le numéro de la commande de l'arrêt. */
  readonly reference: string;
  readonly outcome: StopAdjustmentOutcome;
  /** Pour une remise : l'instant gravé ; `null` pour les autres issues. */
  readonly handedOverAt: Date | null;
  /** Faux : l'heure de la remise n'était pas connue, elle est datée du départ de la tournée. */
  readonly timeKnown: boolean;
}

/** Ce que chaque issue dit : l'objet, et le geste, la commande nommée. */
const STOP_OUTCOME_WORDS: Readonly<
  Record<
    StopAdjustmentOutcome,
    { readonly subject: string; readonly gesture: (reference: string) => string }
  >
> = {
  handed_over: {
    subject: "remise à la porte constatée",
    gesture: (reference) => `a constaté la remise à la porte de ${reference}`,
  },
  already_handed_over: {
    subject: "arrêt clos, commande déjà retirée",
    gesture: (reference) => `a clos l'arrêt de tournée de ${reference}, déjà retirée`,
  },
  brought_back: {
    subject: "marchandise rapportée au dépôt",
    gesture: (reference) => `a constaté que ${reference} est revenue au dépôt`,
  },
  order_cancelled: {
    subject: "arrêt clos, commande annulée",
    gesture: (reference) => `a clos l'arrêt de tournée de ${reference}, annulée`,
  },
};

/** « Constater l'arrêt » : la cloche dit l'issue. */
export function resolvedStopNotice(facts: ResolvedStopFacts): AdjustmentNotice {
  const words = STOP_OUTCOME_WORDS[facts.outcome];
  return {
    adjustment: facts.adjustment,
    subject: `Rattrapage : ${words.subject} pour ${facts.reference}`,
    bodyBy: (author) =>
      `${author} ${words.gesture(facts.reference)}${timeOf(facts)}. Motif : ${facts.adjustment.reason.describe()}.`,
  };
}

/** L'heure d'une remise : connue, ou celle du départ de la tournée. Rien pour les autres issues. */
function timeOf(facts: ResolvedStopFacts): string {
  if (facts.handedOverAt === null) {
    return "";
  }
  const moment = LONG_MOMENT.format(facts.handedOverAt);
  return facts.timeKnown
    ? ` (remise le ${moment})`
    : ` (heure non connue, datée du départ de la tournée le ${moment})`;
}

/** Un geste d'argent fait à la validation d'une proposition, tel que la cloche le dit. */
export interface ValidatedProposalFacts {
  readonly adjustment: AccountingAdjustment;
  /** Le numéro de la commande à la proposition. */
  readonly reference: string;
  readonly gesture: AdjustmentProposalGesture;
}

/** Ce qu'un geste validé dit de lui : son nom, son article élidé ou non, et l'accord. */
export interface ValidatedGestureWords {
  /** « annulation constatée » — l'objet de la notification. */
  readonly noun: string;
  /** « une annulation constatée », « un livré corrigé » — un geste proposé. */
  readonly indefinite: string;
  /** « l'annulation constatée », « le livré corrigé » — la phrase. */
  readonly definite: string;
  /** « validée », « validé » : accordé au genre du nom. */
  readonly validated: string;
}

/**
 * Les mots de chaque geste validé, un par geste : une table exhaustive, pour
 * qu'un geste neuf ne puisse pas sonner sans avoir écrit son article et son
 * accord — un article collé au libellé (« l'livré corrigé ») ne se voit qu'à
 * la lecture.
 */
/** Les mots de chaque geste, avec son article : « une annulation », « un livré corrigé ». */
export function gestureWordsOf(gesture: AdjustmentProposalGesture): ValidatedGestureWords {
  return VALIDATED_GESTURE_WORDS[gesture];
}

const VALIDATED_GESTURE_WORDS: Readonly<Record<AdjustmentProposalGesture, ValidatedGestureWords>> =
  {
    observed_cancellation: {
      noun: "annulation constatée",
      indefinite: "une annulation constatée",
      definite: "l'annulation constatée",
      validated: "validée",
    },
    delivered_correction: {
      noun: "livré corrigé",
      indefinite: "un livré corrigé",
      definite: "le livré corrigé",
      validated: "validé",
    },
    supplement: {
      noun: "complément constaté après coup",
      indefinite: "un complément constaté après coup",
      definite: "le complément constaté après coup",
      validated: "validé",
    },
    substitution: {
      noun: "article remplacé",
      indefinite: "un article remplacé",
      definite: "l'article remplacé",
      validated: "validé",
    },
    delivered_review: {
      noun: "bon remis revu",
      indefinite: "un bon remis revu",
      definite: "le bon remis revu",
      validated: "validé",
    },
  };

/** Pourquoi l'auteur a validé lui-même, tel que la cloche le dit. */
const SELF_APPROVAL_WORDS: Readonly<Record<SelfApprovalReason, string>> = {
  granted_right: "qui en tient le droit",
  four_eyes_off: "la validation à quatre yeux étant éteinte",
};

/** Une proposition validée sonne comme un rattrapage : l'auteur est nommé, la validation dite. */
export function validatedProposalNotice(facts: ValidatedProposalFacts): AdjustmentNotice {
  const words = VALIDATED_GESTURE_WORDS[facts.gesture];
  const ground = facts.adjustment.approval?.selfApprovalGround ?? null;
  const validation =
    ground === null
      ? `${words.validated} par une autre personne`
      : `${words.validated} par son auteur, ${SELF_APPROVAL_WORDS[ground]}`;
  return {
    adjustment: facts.adjustment,
    subject: `Rattrapage : ${words.noun} de ${facts.reference} ${words.validated}`,
    bodyBy: (author) =>
      `${author} a proposé ${words.definite} de ${facts.reference}, ${validation}. Motif : ${facts.adjustment.reason.describe()}.`,
  };
}
