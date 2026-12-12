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
import { MANUAL_INVOICE_BUYER_KIND, MANUAL_INVOICE_SETTLEMENT } from '../values/accounting-values';

/**
 * **La facture libre** (`documentation/comptabilite/facturation/plan-facture-libre.md`) :
 * une facture saisie à la main par le staff. À part de `invoice-phrases.ts`,
 * qui dépasse déjà la taille d'un fichier.
 */

const ENTITY: Noun = { the: 'l’entité émettrice', a: 'une entité émettrice' };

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

export const MANUAL_INVOICE_PHRASES = {
  'invoice.manually_issued': manuallyIssued,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
