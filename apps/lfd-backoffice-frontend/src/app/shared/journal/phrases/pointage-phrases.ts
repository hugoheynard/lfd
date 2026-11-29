import type { JournalFactType } from '@lfd/contracts/journal-facts';

import { optional, strings } from '../payload-read';
import { POINTAGE_RETRACTION_CAUSE } from '../values/accounting-values';
import {
  byActor,
  inUnit,
  name,
  subject,
  subjectLabelOf,
  text,
  value,
  valueIn,
  type Noun,
  type Phrase,
  type PhraseFact,
  type Segment,
} from '../phrase';

/**
 * **Le pointage avant facture** (plan
 * `documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 27 et § 28) — famille `accounting` du catalogue : les bons pointés, le
 * pointage retiré, et le réglage qui fait retenir la facture.
 */

const CLIENT: Noun = { the: 'du client', a: 'd’un client' };
const ORDER: Noun = { the: 'le bon', a: 'un bon' };

/** « du client « X » », lié au sujet du fait. */
function client(fact: PhraseFact): Segment[] {
  const label = subjectLabelOf(fact);
  return label === null
    ? [text(CLIENT.a)]
    : [text(`${CLIENT.the} « `), subject(fact, label), text(' »')];
}

/** « … a pointé 3 bons du client « X » pour la clôture du … : ORD-1, ORD-2 ». */
const pointed: Phrase = (fact) => {
  const orders = strings(fact.payload['orders']);
  const note = optional(fact.payload['note']);
  return byActor(
    fact,
    [
      text('a pointé '),
      value(`${String(orders.length)} bon(s)`),
      text(' '),
      ...client(fact),
      text(' pour la clôture du '),
      inUnit('instant', fact.payload['periodClosesAt']),
      ...(orders.length === 0 ? [] : [text(' : '), name(orders.join(', '))]),
      ...(note === null ? [] : [text(' — « '), name(note), text(' »')]),
    ],
    ['subjectLabel', 'periodClosesAt', 'orders', 'note'],
  );
};

/** « … a retiré le pointage du bon « ORD-1 » (dépointé à la main) ». */
const retracted: Phrase = (fact) => {
  const label = subjectLabelOf(fact);
  return byActor(
    fact,
    [
      text('a retiré le pointage '),
      ...(label === null
        ? [text(`d’${ORDER.a}`)]
        : [text('du bon « '), subject(fact, label), text(' »')]),
      text(' ('),
      valueIn(POINTAGE_RETRACTION_CAUSE, fact.payload['cause'], { inSentence: true }),
      text(')'),
    ],
    ['subjectLabel', 'cause'],
  );
};

/** « … a allumé « Le pointage retient la facture », en service depuis le … ». */
const holdSet: Phrase = (fact) =>
  byActor(
    fact,
    [
      text(fact.payload['to'] === true ? 'a allumé ' : 'a éteint '),
      text('« '),
      name(subjectLabelOf(fact) ?? 'Le pointage retient la facture'),
      text(' »'),
      ...(fact.payload['to'] === true
        ? [text(', en service depuis le '), inUnit('instant', fact.payload['enabledFrom'])]
        : []),
    ],
    ['subjectLabel', 'from', 'to', 'enabledFrom'],
  );

export const POINTAGE_PHRASES = {
  'order_pointage.pointed': pointed,
  'order_pointage.retracted': retracted,
  'accounting_settings.pointage_hold_set': holdSet,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
