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
import {
  MANUAL_ARTICLE_UNIT,
  MANUAL_DEFAULT_PAYMENT,
  MANUAL_NOTICE_SENDING,
} from '../values/accounting-values';

/**
 * **Le référentiel de la facture libre**
 * (`documentation/comptabilite/facturation/plan-facture-libre.md`, § 2.6 ter,
 * § 2.8) : les activités et leurs comptes datés, les articles, les réglages
 * d'une société. Les réglages (`legal_entity.*`) sont ici plutôt que dans
 * `accounting-phrases.ts`, qui dépasse déjà la taille d'un fichier.
 */

const ACTIVITY: Noun = { the: 'l’activité', a: 'une activité' };

/** « l'activité « Événements » », ou « une activité » sans libellé. */
function named(fact: PhraseFact, noun: string, someone: string): Segment[] {
  const label = subjectLabelOf(fact);
  return label === null ? [text(someone)] : [text(`${noun} « `), subject(fact, label), text(' »')];
}

/** « a ouvert l'activité « Événements » ». */
const activityOpened: Phrase = (fact) =>
  byActor(
    fact,
    [text('a ouvert '), ...named(fact, 'l’activité', 'une activité')],
    ['subjectLabel'],
  );

/** « a ajouté à l'activité « Événements » le compte 706100 au taux de 20 %, à partir du 1er janvier 2027 ». */
const accountAdded: Phrase = (fact) => {
  const account = fact.payload['account'];
  return byActor(
    fact,
    [
      text('a ajouté à '),
      ...named(fact, 'l’activité', 'une activité'),
      text(' le compte '),
      value(typeof account === 'string' ? account : '—'),
      text(' au taux de '),
      inUnit('percent', fact.payload['ratePercent']),
      text(', à partir du '),
      inUnit('day', fact.payload['effectiveFrom']),
    ],
    ['subjectLabel', 'account', 'ratePercent', 'effectiveFrom'],
  );
};

const ARTICLE_KEYS = [
  'subjectLabel',
  'label',
  'unitCode',
  'defaultUnitPriceMillicents',
  'vatRatePercent',
  'activity',
] as const;

/** « l'article « COFFRET — Coffret » (pièce, 20,00 € HT, TVA 5,5 %, activité « BTOB - ventes PF ») ». */
function articleValues(fact: PhraseFact): Segment[] {
  return [
    ...named(fact, 'l’article', 'un article'),
    text(' ('),
    valueIn(MANUAL_ARTICLE_UNIT, fact.payload['unitCode'], { inSentence: true }),
    text(', '),
    inUnit('millicents', fact.payload['defaultUnitPriceMillicents']),
    text(' HT, TVA '),
    inUnit('percent', fact.payload['vatRatePercent']),
    text(', '),
    ...cite(ACTIVITY, fact.payload['activity']),
    text(')'),
  ];
}

const articleCreated: Phrase = (fact) =>
  byActor(fact, [text('a créé '), ...articleValues(fact)], ARTICLE_KEYS);

const articleRevised: Phrase = (fact) =>
  byActor(fact, [text('a modifié '), ...articleValues(fact)], ARTICLE_KEYS);

const articleArchived: Phrase = (fact) =>
  byActor(fact, [text('a archivé '), ...named(fact, 'l’article', 'un article')], ['subjectLabel']);

const articleRestored: Phrase = (fact) =>
  byActor(fact, [text('a restauré '), ...named(fact, 'l’article', 'un article')], ['subjectLabel']);

/** « a réglé la facture libre de l'entité « … » : échéance à 30 jours, virement par défaut, devis valable 30 jours, clients divers CDIVERS ». */
const settingsChanged: Phrase = (fact) => {
  const code = fact.payload['sundryCustomersLedgerCode'];
  return byActor(
    fact,
    [
      text('a réglé la facture libre de '),
      ...named(fact, 'l’entité émettrice', 'une entité émettrice'),
      text(' : échéance à '),
      inUnit('days', fact.payload['paymentDueDays']),
      text(', '),
      valueIn(MANUAL_DEFAULT_PAYMENT, fact.payload['defaultPaymentChoice'], { inSentence: true }),
      text(' par défaut, devis valable '),
      inUnit('days', fact.payload['quoteValidityDays']),
      text(', clients divers '),
      value(typeof code === 'string' ? code : 'non réglé'),
      ...(fact.payload['noticeSending'] === undefined
        ? []
        : [
            text(', envoi des e-mails '),
            valueIn(MANUAL_NOTICE_SENDING, fact.payload['noticeSending'], { inSentence: true }),
          ]),
      ...(fact.payload['directDebitOpen'] === undefined
        ? []
        : [
            text(', prélèvement des factures libres '),
            value(fact.payload['directDebitOpen'] === true ? 'ouvert' : 'fermé'),
          ]),
    ],
    [
      'subjectLabel',
      'paymentDueDays',
      'defaultPaymentChoice',
      'quoteValidityDays',
      'sundryCustomersLedgerCode',
      'noticeSending',
      'directDebitOpen',
    ],
  );
};

export const MANUAL_INVOICING_REFERENCE_PHRASES = {
  'accounting_activity.opened': activityOpened,
  'accounting_activity.account_added': accountAdded,
  'manual_invoice_article.created': articleCreated,
  'manual_invoice_article.revised': articleRevised,
  'manual_invoice_article.archived': articleArchived,
  'manual_invoice_article.restored': articleRestored,
  'legal_entity.manual_invoice_settings_changed': settingsChanged,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
