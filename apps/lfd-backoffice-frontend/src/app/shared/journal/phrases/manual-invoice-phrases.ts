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
} from '../phrase';
import {
  MANUAL_CREDIT_NOTE_SCOPE,
  MANUAL_INVOICE_BUYER_KIND,
  MANUAL_INVOICE_SETTLEMENT,
} from '../values/accounting-values';

/**
 * **La facture libre** (`documentation/comptabilite/facturation/plan-facture-libre.md`) :
 * une facture saisie à la main par le staff. À part de `invoice-phrases.ts`,
 * qui dépasse déjà la taille d'un fichier.
 */

const ENTITY: Noun = { the: 'l’entité émettrice', a: 'une entité émettrice' };
const ON_INVOICE: Noun = { the: 'sur la facture libre', a: 'sur une facture libre' };

/** « a émis la facture libre « FA-… » à Jeanne Martin (particulier), au virement, activité …, chez l'entité … — 42,20 € ». */
const manuallyIssued: Phrase = (fact) => {
  const label = subjectLabelOf(fact);
  const buyer = fact.payload['buyerName'];
  const activity = fact.payload['activityName'];
  return byActor(
    fact,
    [
      text('a émis '),
      ...(label === null
        ? [text('une facture libre')]
        : [text('la facture libre « '), subject(fact, label), text(' »')]),
      text(' à '),
      value(typeof buyer === 'string' ? buyer : '—'),
      text(' ('),
      valueIn(MANUAL_INVOICE_BUYER_KIND, fact.payload['buyerKind'], { inSentence: true }),
      text('), '),
      valueIn(MANUAL_INVOICE_SETTLEMENT, fact.payload['settlement'], { inSentence: true }),
      text(', activité '),
      value(typeof activity === 'string' ? activity : '—'),
      text(', chez '),
      ...cite(ENTITY, fact.payload['legalEntity']),
      text(' — '),
      inUnit('cents', fact.payload['totalCents']),
    ],
    [
      'subjectLabel',
      'buyerName',
      'buyerKind',
      'settlement',
      'activityName',
      'legalEntity',
      'totalCents',
    ],
  );
};

/** « a émis l'avoir « FA-… » (partiel) sur la facture libre « FA-… », pour Jeanne Martin — motif : … — 12,00 € ». */
const manualCreditNoteIssued: Phrase = (fact) => {
  const label = subjectLabelOf(fact);
  const buyer = fact.payload['buyerName'];
  const reason = fact.payload['reason'];
  return byActor(
    fact,
    [
      text('a émis '),
      ...(label === null
        ? [text('un avoir')]
        : [text('l’avoir « '), subject(fact, label), text(' »')]),
      text(' ('),
      valueIn(MANUAL_CREDIT_NOTE_SCOPE, fact.payload['scope'], { inSentence: true }),
      text(') '),
      ...cite(ON_INVOICE, fact.payload['invoice']),
      text(', pour '),
      value(typeof buyer === 'string' ? buyer : '—'),
      text(' — motif : '),
      value(typeof reason === 'string' ? reason : '—'),
      text(' — '),
      inUnit('cents', fact.payload['totalCents']),
    ],
    ['subjectLabel', 'invoice', 'buyerName', 'scope', 'reason', 'totalCents'],
  );
};

const FROM_ACTIVITY: Noun = { the: 'l’activité', a: 'une activité' };

/** « a rangé la facture libre « FA-… » : de l’activité « À ranger » à l’activité « … » ». */
const manualActivityChanged: Phrase = (fact) => {
  const label = subjectLabelOf(fact);
  return byActor(
    fact,
    [
      text('a changé le choix comptable de '),
      ...(label === null
        ? [text('une facture libre')]
        : [text('la facture libre « '), subject(fact, label), text(' »')]),
      text(' : avant, '),
      ...cite(FROM_ACTIVITY, fact.payload['from']),
      text(' ; maintenant, '),
      ...cite(FROM_ACTIVITY, fact.payload['to']),
    ],
    ['subjectLabel', 'from', 'to'],
  );
};

export const MANUAL_INVOICE_PHRASES = {
  'invoice.manually_issued': manuallyIssued,
  'invoice.manual_activity_changed': manualActivityChanged,
  'invoice.manual_credit_note_issued': manualCreditNoteIssued,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
