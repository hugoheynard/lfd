import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import { optional, recordOf } from '../payload-read';
import {
  byActor,
  name,
  said,
  subject,
  subjectLabelOf,
  text,
  type Phrase,
  type PhraseFact,
  type Segment,
} from '../phrase';

/**
 * **Ce qui s'est passé sur une commande après le colisage** (`documentation/commandes/reliquat/reliquat.md`, § 7)
 * — le manque signalé, l'impression d'un bon de livraison, la lettre
 * au client, le livré corrigé après la remise, le complément constaté après coup. Le sujet est la commande ; le détail rend le reste de la charge.
 */

/** « la commande ORD-142 », liée à sa fiche ; « une commande » sans libellé. */
function order(fact: PhraseFact): Segment[] {
  const label = subjectLabelOf(fact);
  return label === null ? [text('une commande')] : [text('la commande '), subject(fact, label)];
}

/**
 * « Cécile Martin a signalé un manque au colisage sur la commande ORD-142 » —
 * `reportedBy` cite la fiche qui a signalé ; la ligne est écrite par la
 * machine, d'où le repli sur l'auteur seulement quand elle ne la nomme pas.
 */
const shortfallReported: Phrase = (fact) => {
  const cited = recordOf(fact.payload['reportedBy']);
  const by = cited === null ? null : optional(cited['name']);
  const rest = [text('a signalé un manque au colisage sur '), ...order(fact)];
  return by === null
    ? byActor(fact, rest, ['subjectLabel'])
    : said([name(by), text(' '), ...rest], ['subjectLabel', 'reportedBy']);
};

const shortfallLetterSent: Phrase = (fact) =>
  byActor(
    fact,
    [text('a écrit au client du départ incomplet de '), ...order(fact)],
    ['subjectLabel'],
  );

/** « Cécile Martin a noté la référence de l'application sur la commande ORD-142 : UE-4471 ». */
const thirdPartyReferenceRecorded: Phrase = (fact) =>
  byActor(
    fact,
    [
      text("a noté la référence de l'application sur "),
      ...order(fact),
      text(` : ${optional(fact.payload['orderReference']) ?? ''}`),
    ],
    ['subjectLabel', 'orderReference'],
  );

const notePrinted: Phrase = (fact) => {
  const number = optional(fact.payload['noteNumber']);
  const version = fact.payload['contentVersion'];
  return byActor(
    fact,
    [
      text('a imprimé le bon de livraison '),
      ...(number === null ? [] : [name(number)]),
      ...(typeof version === 'number' ? [text(` (version ${String(version)})`)] : []),
      text(' de '),
      ...order(fact),
    ],
    ['subjectLabel', 'noteNumber', 'contentVersion'],
  );
};

/**
 * « Camille Martin a validé la correction du livré du bon BL-142-1 (version 2)
 * de la commande ORD-142 » — le livré corrigé après la remise
 * (`le-pointage-et-les-rattrapages.md`). L'auteur de la proposition,
 * le livré et les montants avant et après sont au détail.
 */
const deliveredCorrected: Phrase = (fact) => {
  const number = optional(fact.payload['noteNumber']);
  const version = fact.payload['contentVersion'];
  return byActor(
    fact,
    [
      text('a validé la correction du livré du bon '),
      ...(number === null ? [] : [name(number)]),
      ...(typeof version === 'number' ? [text(` (version ${String(version)})`)] : []),
      text(' de '),
      ...order(fact),
    ],
    ['subjectLabel', 'noteNumber', 'contentVersion'],
  );
};

/**
 * « Cécile Martin a validé le complément ORD-160 de la commande ORD-142 » —
 * le sujet est le complément ; son origine est nommée par la charge. Un
 * remplacement d'article (§ 35, partie 7) se dit « le remplacement ».
 */
const supplementRecorded: Phrase = (fact) => {
  const origin = recordOf(fact.payload['origin']);
  const originNumber = origin === null ? null : optional(origin['name']);
  const label = subjectLabelOf(fact);
  const replaced = fact.payload['kind'] === 'substitution';
  return byActor(
    fact,
    [
      text(replaced ? 'a validé le remplacement' : 'a validé le complément'),
      ...(label === null ? [] : [text(' '), subject(fact, label)]),
      ...(originNumber === null ? [] : [text(' de la commande '), name(originNumber)]),
    ],
    ['subjectLabel', 'origin'],
  );
};

/** « a fait un geste commercial sur la commande ORD-… » — le complément est nommé par le fait. */
const gestureRecorded: Phrase = (fact) => {
  const label = subjectLabelOf(fact);
  return byActor(
    fact,
    [
      text('a fait un geste commercial'),
      ...(label === null ? [] : [text(' sur la commande '), subject(fact, label)]),
    ],
    ['subjectLabel'],
  );
};

/**
 * « a posé / a retiré / a modifié les gestes commerciaux du bon de la commande
 * ORD-… » — l'état avant et après est au détail.
 */
const gesturesChanged: Phrase = (fact) => {
  const isEmpty = (key: string): boolean => {
    const gestures = fact.payload[key];
    return Array.isArray(gestures) && gestures.length === 0;
  };
  const verb = isEmpty('before') ? 'a posé' : isEmpty('after') ? 'a retiré' : 'a modifié';
  return byActor(
    fact,
    [text(`${verb} les gestes commerciaux du bon de `), ...order(fact)],
    ['subjectLabel'],
  );
};

/** « a ramené le geste commercial de ORD-788 sur le bon de la commande ORD-548 ». */
const gestureMovedToNote: Phrase = (fact) => {
  const origin = recordOf(fact.payload['origin']);
  const originNumber = origin === null ? null : optional(origin['name']);
  const label = subjectLabelOf(fact);
  return byActor(
    fact,
    [
      text('a ramené le geste commercial'),
      ...(label === null ? [] : [text(' de '), subject(fact, label)]),
      ...(originNumber === null
        ? [text(' sur le bon de sa commande')]
        : [text(' sur le bon de la commande '), name(originNumber)]),
    ],
    ['subjectLabel', 'origin'],
  );
};

export const ORDER_TRACE_PHRASES = {
  'order.shortfall_reported': shortfallReported,
  'order.shortfall_letter_sent': shortfallLetterSent,
  'order.third_party_reference_recorded': thirdPartyReferenceRecorded,
  'delivery_note.printed': notePrinted,
  'order.delivered_corrected': deliveredCorrected,
  'order.supplement_recorded': supplementRecorded,
  'order.gesture_recorded': gestureRecorded,
  'order.gestures_changed': gesturesChanged,
  'order.gesture_moved_to_note': gestureMovedToNote,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
