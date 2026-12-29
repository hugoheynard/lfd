import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import {
  byActor,
  cite,
  inUnit,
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
import { MANUAL_NOTICE_SENDING } from '../values/accounting-values';

/**
 * **Le devis libre** (`documentation/comptabilite/facturation/plan-facture-libre.md`,
 * § 2.12 decies) : créé, modifié, envoyé, son e-mail, refusé, facturé.
 */

const ENTITY: Noun = { the: 'l’entité émettrice', a: 'une entité émettrice' };
const QUOTE: Noun = { the: 'le devis', a: 'un devis' };
const INVOICE: Noun = { the: 'la facture libre', a: 'une facture libre' };

/** « le devis « DV-… » », ou « un devis » sans libellé. */
function quote(fact: PhraseFact): Segment[] {
  const label = subjectLabelOf(fact);
  return label === null
    ? [text('un devis')]
    : [text('le devis « '), subject(fact, label), text(' »')];
}

function buyer(fact: PhraseFact): Segment {
  const name = fact.payload['buyerName'];
  return value(typeof name === 'string' ? name : '—');
}

/** « a créé le devis « DV-… » pour X, chez l'entité …, valable jusqu'au … — 42,20 € ». */
const created: Phrase = (fact) => {
  const source = fact.payload['duplicatedFrom'];
  return byActor(
    fact,
    [
      text('a créé '),
      ...quote(fact),
      text(' pour '),
      buyer(fact),
      text(', chez '),
      ...cite(ENTITY, fact.payload['legalEntity']),
      ...(source === null || source === undefined
        ? []
        : [text(', dupliqué de '), ...cite(QUOTE, source)]),
      text(', valable jusqu’au '),
      inUnit('day', fact.payload['validUntil']),
      text(' — '),
      inUnit('cents', fact.payload['totalCents']),
    ],
    ['subjectLabel', 'buyerName', 'legalEntity', 'duplicatedFrom', 'validUntil', 'totalCents'],
  );
};

/** « a modifié le devis « DV-… » pour X, valable jusqu'au … — 42,20 € ». */
const revised: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a modifié '),
      ...quote(fact),
      text(' pour '),
      buyer(fact),
      text(', valable jusqu’au '),
      inUnit('day', fact.payload['validUntil']),
      text(' — '),
      inUnit('cents', fact.payload['totalCents']),
    ],
    ['subjectLabel', 'buyerName', 'validUntil', 'totalCents'],
  );

/** « a envoyé le devis « DV-… » à X (e-mail automatique) — 42,20 € ». */
const sent: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a envoyé '),
      ...quote(fact),
      text(' à '),
      buyer(fact),
      text(' (envoi de l’e-mail '),
      valueIn(MANUAL_NOTICE_SENDING, fact.payload['noticeSending'], { inSentence: true }),
      text(')'),
      text(', valable jusqu’au '),
      inUnit('day', fact.payload['validUntil']),
      text(' — '),
      inUnit('cents', fact.payload['totalCents']),
    ],
    ['subjectLabel', 'buyerName', 'noticeSending', 'validUntil', 'totalCents'],
  );

/** « a demandé l'e-mail du devis « DV-… » ». */
const noticeRequested: Phrase = (fact) =>
  byActor(fact, [text('a demandé l’e-mail de '), ...quote(fact)], ['subjectLabel']);

/** « a noté le refus du devis « DV-… » par X — motif : … ». */
const declined: Phrase = (fact) => {
  const reason = fact.payload['reason'];
  return byActor(
    fact,
    [
      text('a noté le refus de '),
      ...quote(fact),
      text(' par '),
      buyer(fact),
      text(' — motif : '),
      value(typeof reason === 'string' ? reason : '—'),
    ],
    ['subjectLabel', 'buyerName', 'reason'],
  );
};

/** « a joint l'exemplaire signé du devis « DV-… » par X (« signe.pdf ») ». */
const signedReceived: Phrase = (fact) => {
  const fileName = fact.payload['fileName'];
  return byActor(
    fact,
    [
      text('a joint l’exemplaire signé par '),
      buyer(fact),
      text(' pour '),
      ...quote(fact),
      text(' — '),
      value(typeof fileName === 'string' ? fileName : '—'),
    ],
    ['subjectLabel', 'buyerName', 'fileName'],
  );
};

/** « a facturé le devis « DV-… » : la facture libre « FA-… » — 42,20 € ». */
const invoiced: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a facturé '),
      ...quote(fact),
      text(' : '),
      ...cite(INVOICE, fact.payload['invoice']),
      text(' — '),
      inUnit('cents', fact.payload['totalCents']),
    ],
    ['subjectLabel', 'invoice', 'totalCents'],
  );

export const MANUAL_QUOTE_PHRASES = {
  'manual_quote.created': created,
  'manual_quote.revised': revised,
  'manual_quote.sent': sent,
  'manual_quote.notice_requested': noticeRequested,
  'manual_quote.declined': declined,
  'manual_quote.signed_received': signedReceived,
  'manual_quote.invoiced': invoiced,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
