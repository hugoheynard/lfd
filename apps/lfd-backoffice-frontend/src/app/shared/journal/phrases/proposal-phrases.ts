import {
  DELIVERED_CORRECTION_REASON_CODES,
  DELIVERED_CORRECTION_REASON_LABELS,
  DELIVERED_SUPPLEMENT_REASON_CODES,
  DELIVERED_SUPPLEMENT_REASON_LABELS,
  OBSERVED_CANCELLATION_CAUSE_LABELS,
  OBSERVED_CANCELLATION_CAUSES,
  SUBSTITUTION_REASON_CODES,
  SUBSTITUTION_REASON_LABELS,
} from '@lfd/contracts';
import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import { optional } from '../payload-read';
import { ADJUSTMENT_PROPOSAL_GESTURE } from '../values/accounting-values';
import {
  byActor,
  name,
  subject,
  subjectLabelOf,
  text,
  value,
  valueIn,
  type Phrase,
  type PhraseFact,
  type Segment,
} from '../phrase';

/**
 * **La validation à deux des rattrapages d'argent** (plan
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) — famille `accounting` du catalogue : une proposition faite,
 * validée, refusée, retirée, ou refusée par le propriétaire du geste.
 */

/** « de la commande « CMD-1 » », lié au sujet du fait. */
function order(fact: PhraseFact): Segment[] {
  const label = subjectLabelOf(fact);
  return label === null
    ? [text('d’une commande')]
    : [text('de la commande « '), subject(fact, label), text(' »')];
}

/** « l’annulation constatée », le geste en minuscules dans la phrase. */
function gesture(fact: PhraseFact): Segment[] {
  return [text('« '), valueIn(ADJUSTMENT_PROPOSAL_GESTURE, fact.payload['gesture']), text(' »')];
}

/** Le motif en mots quand le dictionnaire d'un geste le connaît ; le code sinon. */
function reasonLabel(code: string | null): string | null {
  const cause = OBSERVED_CANCELLATION_CAUSES.find((known) => known === code);
  if (cause !== undefined) {
    return OBSERVED_CANCELLATION_CAUSE_LABELS[cause];
  }
  const delivered = DELIVERED_CORRECTION_REASON_CODES.find((known) => known === code);
  if (delivered !== undefined) {
    return DELIVERED_CORRECTION_REASON_LABELS[delivered];
  }
  const supplement = DELIVERED_SUPPLEMENT_REASON_CODES.find((known) => known === code);
  if (supplement !== undefined) {
    return DELIVERED_SUPPLEMENT_REASON_LABELS[supplement];
  }
  const substitution = SUBSTITUTION_REASON_CODES.find((known) => known === code);
  return substitution === undefined ? code : SUBSTITUTION_REASON_LABELS[substitution];
}

/** Le motif : la cause en mots quand le dictionnaire la connaît, puis le texte saisi. */
function reason(fact: PhraseFact): Segment[] {
  const code = optional(fact.payload['reasonCode']);
  const typed = optional(fact.payload['reason']);
  const label = reasonLabel(code);
  return [
    ...(label === null ? [] : [text(' — motif : '), value(label)]),
    ...(typed === null || typed === '' ? [] : [text(' — « '), name(typed), text(' »')]),
  ];
}

/** « … a proposé « Annulation constatée » de la commande « CMD-1 » — motif : Client absent ». */
const proposed: Phrase = (fact) =>
  byActor(
    fact,
    [text('a proposé '), ...gesture(fact), text(' '), ...order(fact), ...reason(fact)],
    ['subjectLabel', 'gesture', 'reasonCode', 'reason'],
  );

/**
 * Pourquoi l'auteur a validé lui-même : la validation à quatre yeux éteinte,
 * ou son droit propre (un fait écrit avant `selfApprovalGround` n'a que
 * `selfApproved`).
 */
function selfApproval(fact: PhraseFact): Segment[] {
  if (fact.payload['selfApprovalGround'] === 'four_eyes_off') {
    return [text(', validée par son auteur, validation à quatre yeux éteinte')];
  }
  return fact.payload['selfApproved'] === true
    ? [text(', proposée par lui-même (droit de valider ses propres rattrapages)')]
    : [];
}

/** « … a validé « Annulation constatée » de la commande « CMD-1 » ». */
const approved: Phrase = (fact) =>
  byActor(
    fact,
    [text('a validé '), ...gesture(fact), text(' '), ...order(fact), ...selfApproval(fact)],
    ['subjectLabel', 'gesture', 'selfApproved', 'selfApprovalGround'],
  );

/** « … a refusé la proposition de rattrapage de la commande « CMD-1 » — « note » ». */
const rejected: Phrase = (fact) => {
  const note = optional(fact.payload['note']);
  return byActor(
    fact,
    [
      text('a refusé la proposition de rattrapage '),
      ...order(fact),
      ...(note === null ? [] : [text(' — « '), name(note), text(' »')]),
    ],
    ['subjectLabel', 'note'],
  );
};

/** « … a retiré sa proposition de rattrapage de la commande « CMD-1 » ». */
const withdrawn: Phrase = (fact) =>
  byActor(fact, [text('a retiré sa proposition de rattrapage '), ...order(fact)], ['subjectLabel']);

/** « … a voulu valider la proposition de la commande « CMD-1 », refusée par la commande : … ». */
const failed: Phrase = (fact) => {
  const message = optional(fact.payload['message']);
  return byActor(
    fact,
    [
      text('a voulu valider la proposition de rattrapage '),
      ...order(fact),
      text(', mais le geste a été refusé'),
      ...(message === null ? [] : [text(' : '), name(message)]),
    ],
    ['subjectLabel', 'message'],
  );
};

export const PROPOSAL_PHRASES = {
  'accounting_adjustment_proposal.proposed': proposed,
  'accounting_adjustment_proposal.approved': approved,
  'accounting_adjustment_proposal.rejected': rejected,
  'accounting_adjustment_proposal.withdrawn': withdrawn,
  'accounting_adjustment_proposal.failed': failed,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
