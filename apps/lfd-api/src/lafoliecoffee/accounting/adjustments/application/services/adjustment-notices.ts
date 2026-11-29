import { BUSINESS_TIME_ZONE, type StopAdjustmentOutcome } from "@lfd/contracts";

import type { AccountingAdjustment } from "../../domain/entities/accounting-adjustment.js";
import type { AdjustmentNotice } from "./adjustment-bell.js";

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
  /** Ce que le geste est, en mots : « annulation constatée ». */
  readonly label: string;
}

/** Une proposition validée sonne comme un rattrapage : l'auteur est nommé, la validation dite. */
export function validatedProposalNotice(facts: ValidatedProposalFacts): AdjustmentNotice {
  const selfApproved = facts.adjustment.approval?.selfApproved === true;
  const validation = selfApproved
    ? "validée par son auteur, qui en tient le droit"
    : "validée par une autre personne";
  return {
    adjustment: facts.adjustment,
    subject: `Rattrapage : ${facts.label} de ${facts.reference} validée`,
    bodyBy: (author) =>
      `${author} a proposé l'${facts.label} de ${facts.reference}, ${validation}. Motif : ${facts.adjustment.reason.describe()}.`,
  };
}
