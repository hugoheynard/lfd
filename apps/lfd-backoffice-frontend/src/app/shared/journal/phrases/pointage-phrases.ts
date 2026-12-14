import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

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
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) — famille `accounting` du catalogue : les bons pointés, le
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

const RESTAURANT: Noun = { the: 'du restaurant', a: 'd’un restaurant' };

/**
 * « … a pointé 2 commande(s) du restaurant « X » pour le mois 2026-03 : ORD-1,
 * ORD-2 » — le pointage d'un restaurant, sans clôture de facturation (voir
 * `commandes-a-zero-et-offertes.md`, § 8).
 */
const inHousePointed: Phrase = (fact) => {
  const orders = strings(fact.payload['orders']);
  const note = optional(fact.payload['note']);
  const month = optional(fact.payload['month']);
  const label = subjectLabelOf(fact);
  return byActor(
    fact,
    [
      text('a pointé '),
      value(`${String(orders.length)} commande(s)`),
      ...(label === null
        ? [text(` ${RESTAURANT.a}`)]
        : [text(` ${RESTAURANT.the} « `), subject(fact, label), text(' »')]),
      ...(month === null ? [] : [text(' pour le mois '), value(month)]),
      ...(orders.length === 0 ? [] : [text(' : '), name(orders.join(', '))]),
      ...(note === null ? [] : [text(' — « '), name(note), text(' »')]),
    ],
    ['subjectLabel', 'month', 'orders', 'note'],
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

/** « … a allumé « Le pointage retient la facture » » — ou éteint. */
const holdSet: Phrase = (fact) =>
  byActor(
    fact,
    [
      text(fact.payload['to'] === true ? 'a allumé ' : 'a éteint '),
      text('« '),
      name(subjectLabelOf(fact) ?? 'Le pointage retient la facture'),
      text(' »'),
    ],
    ['subjectLabel', 'from', 'to', 'enabledFrom'],
  );

/** « … a éteint « Validation à quatre yeux » » — ou allumé. */
const fourEyesSet: Phrase = (fact) =>
  byActor(
    fact,
    [
      text(fact.payload['to'] === true ? 'a allumé ' : 'a éteint '),
      text('« '),
      name(subjectLabelOf(fact) ?? 'Validation à quatre yeux'),
      text(' »'),
    ],
    ['subjectLabel', 'from', 'to'],
  );

export const POINTAGE_PHRASES = {
  'order_pointage.pointed': pointed,
  'order_pointage.retracted': retracted,
  'in_house_orders.pointed': inHousePointed,
  'accounting_settings.pointage_hold_set': holdSet,
  'accounting_settings.four_eyes_set': fourEyesSet,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
