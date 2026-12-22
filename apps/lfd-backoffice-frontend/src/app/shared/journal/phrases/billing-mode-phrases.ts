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
  type Phrase,
  type PhraseFact,
  type Segment,
} from '../phrase';
import { BILLING_RHYTHM_KIND, CARD_GROUPING, COLLECTION_MEANS } from '../values/accounting-values';
import { billingRhythm, ENTITY, entity } from './accounting-phrases';

/**
 * **Les dates des modes, le mode d'un payeur** (lot M1, plan
 * `documentation/comptabilite/facturation/plan-rythme-de-facturation.md`,
 * §16.6-7). À part de `accounting-phrases.ts`, qui dépasse déjà la taille
 * d'un fichier. Guide : en tête de `phrase-registry.ts`.
 */

/** Les dates d'un mode, dites comme un rythme : « chaque semaine le mercredi ». */
function modeDates(mode: unknown, days: unknown): string {
  return billingRhythm({ kind: mode, days });
}

/**
 * « a programmé les dates du mode Hebdomadaire de l'entité émettrice « X » :
 * chaque semaine le mercredi, à partir du … (au lieu de chaque semaine le
 * lundi) » — ou l'annulation d'un programmé.
 */
const billingModeDatesChanged: Phrase = (fact) => {
  const mode = fact.payload['mode'];
  const from = modeDates(mode, fact.payload['from']);
  const to = modeDates(mode, fact.payload['to']);
  const keys = ['subjectLabel', 'mode', 'from', 'to', 'effectiveAt', 'cancelled'];
  const ofMode = [text('les dates du mode '), valueIn(BILLING_RHYTHM_KIND, mode), text(' ')];
  if (fact.payload['cancelled'] === true) {
    return byActor(
      fact,
      [
        text('a annulé le changement programmé pour le '),
        inUnit('instant', fact.payload['effectiveAt']),
        text(' : '),
        ...ofMode,
        ...entity(fact, 'de'),
        text(' restent '),
        value(to),
        text(' (au lieu de '),
        value(from),
        text(')'),
      ],
      keys,
    );
  }
  return byActor(
    fact,
    [
      text('a programmé '),
      ...ofMode,
      ...entity(fact, 'de'),
      text(' : '),
      value(to),
      text(', à partir du '),
      inUnit('instant', fact.payload['effectiveAt']),
      text(' (au lieu de '),
      value(from),
      text(')'),
    ],
    keys,
  );
};

/** Le payeur, sujet de la ligne : « « Le Bistrot » », lié à sa fiche. */
function payer(fact: PhraseFact): Segment[] {
  const label = subjectLabelOf(fact);
  return label === null ? [text('un client')] : [text('« '), subject(fact, label), text(' »')];
}

/**
 * « a programmé le mode de facturation de « Le Bistrot » chez l'entité
 * émettrice « X » : Hebdomadaire, à partir du … (au lieu de Mensuel) » — ou
 * l'annulation d'un passage programmé. Un mode posé immédiatement (`immediate`,
 * un payeur qui n'a jamais commandé) dit « dès maintenant » : son
 * `effectiveAt` est la dernière clôture passée, une date qui tromperait.
 */
const payerBillingModeChanged: Phrase = (fact) => {
  const keys = [
    'subjectLabel',
    'legalEntity',
    'from',
    'to',
    'effectiveAt',
    'cancelled',
    'immediate',
  ];
  const atEntity = [text(' chez '), ...cite(ENTITY[''], fact.payload['legalEntity'])];
  if (fact.payload['cancelled'] === true) {
    return byActor(
      fact,
      [
        text('a annulé le passage de '),
        ...payer(fact),
        text(' au mode '),
        valueIn(BILLING_RHYTHM_KIND, fact.payload['from'], { inSentence: true }),
        text(' prévu le '),
        inUnit('instant', fact.payload['effectiveAt']),
        ...atEntity,
        text(' : il reste au mode '),
        valueIn(BILLING_RHYTHM_KIND, fact.payload['to'], { inSentence: true }),
      ],
      keys,
    );
  }
  const immediate = fact.payload['immediate'] === true;
  return byActor(
    fact,
    [
      text(
        immediate
          ? 'a changé le mode de facturation de '
          : 'a programmé le mode de facturation de ',
      ),
      ...payer(fact),
      ...atEntity,
      text(' : '),
      valueIn(BILLING_RHYTHM_KIND, fact.payload['to'], { inSentence: true }),
      ...(immediate
        ? [text(', dès maintenant')]
        : [text(', à partir du '), inUnit('instant', fact.payload['effectiveAt'])]),
      text(' (au lieu de '),
      valueIn(BILLING_RHYTHM_KIND, fact.payload['from'], { inSentence: true }),
      text(')'),
    ],
    keys,
  );
};

/**
 * « a passé le moyen d'encaissement de « Le Bistrot » chez l'entité émettrice
 * « X » : virement bancaire, dès maintenant (au lieu de prélèvement SEPA) —
 * motif : … » — programmé « à partir de la clôture du … », ou l'annulation
 * d'un passage programmé. Le motif est consommé dans la phrase.
 */
const payerCollectionMeansChanged: Phrase = (fact) => {
  const keys = [
    'subjectLabel',
    'legalEntity',
    'from',
    'to',
    'effectiveAt',
    'cancelled',
    'immediate',
    'reason',
  ];
  const means = (raw: unknown): Segment => valueIn(COLLECTION_MEANS, raw, { inSentence: true });
  const atEntity = [text(' chez '), ...cite(ENTITY[''], fact.payload['legalEntity'])];
  const reason = fact.payload['reason'];
  const motive =
    typeof reason === 'string' && reason.trim() !== '' ? [text(' — motif : '), value(reason)] : [];
  if (fact.payload['cancelled'] === true) {
    return byActor(
      fact,
      [
        text('a annulé le passage de '),
        ...payer(fact),
        text(' au '),
        means(fact.payload['from']),
        text(' prévu à la clôture du '),
        inUnit('instant', fact.payload['effectiveAt']),
        ...atEntity,
        text(' : il reste au '),
        means(fact.payload['to']),
        ...motive,
      ],
      keys,
    );
  }
  const immediate = fact.payload['immediate'] === true;
  return byActor(
    fact,
    [
      text(
        immediate
          ? 'a passé le moyen d’encaissement de '
          : 'a programmé le moyen d’encaissement de ',
      ),
      ...payer(fact),
      ...atEntity,
      text(' : '),
      means(fact.payload['to']),
      ...(immediate
        ? [text(', dès maintenant')]
        : [text(', à partir de la clôture du '), inUnit('instant', fact.payload['effectiveAt'])]),
      text(' (au lieu de '),
      means(fact.payload['from']),
      text(')'),
      ...motive,
    ],
    keys,
  );
};

/** « a figé le code comptable de « Le Bistrot » : CLEBISTROT ». */
const payerLedgerCodeAssigned: Phrase = (fact) => {
  const code = fact.payload['code'];
  return byActor(
    fact,
    [
      text('a figé le code comptable de '),
      ...payer(fact),
      text(' : '),
      value(typeof code === 'string' ? code : '—'),
    ],
    ['subjectLabel', 'code'],
  );
};

/** Un réglage de facture carte, dans la phrase : « à chaque commande », « regroupée ». */
function grouping(raw: unknown): Segment {
  return valueIn(CARD_GROUPING, raw, { inSentence: true });
}

/**
 * « a programmé la facture des paiements par carte de « Le Bistrot » chez
 * « X » : regroupée, à partir de la clôture du … (au lieu de à chaque
 * commande) — motif : … » (`plan-facture-carte-regroupee.md`, § 3.2).
 */
const payerCardInvoicingChanged: Phrase = (fact) => {
  const immediate = fact.payload['immediate'] === true;
  const reason = fact.payload['reason'];
  return byActor(
    fact,
    [
      text(
        immediate
          ? 'a passé la facture des paiements par carte de '
          : 'a programmé la facture des paiements par carte de ',
      ),
      ...payer(fact),
      text(' chez '),
      ...cite(ENTITY[''], fact.payload['legalEntity']),
      text(' : '),
      grouping(fact.payload['to']),
      ...(immediate
        ? [text(', dès maintenant')]
        : [text(', à partir de la clôture du '), inUnit('instant', fact.payload['effectiveAt'])]),
      text(' (au lieu de '),
      grouping(fact.payload['from']),
      text(')'),
      ...(typeof reason === 'string' && reason.trim() !== ''
        ? [text(' — motif : '), value(reason)]
        : []),
    ],
    ['subjectLabel', 'legalEntity', 'from', 'to', 'effectiveAt', 'immediate', 'reason'],
  );
};

/**
 * « a annulé le passage de « Le Bistrot » à la facture regroupée prévu à la
 * clôture du … chez « X » : elle reste à chaque commande ».
 */
const payerCardInvoicingCancelled: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a annulé le changement de la facture des paiements par carte de '),
      ...payer(fact),
      text(' prévu à la clôture du '),
      inUnit('instant', fact.payload['effectiveAt']),
      text(' chez '),
      ...cite(ENTITY[''], fact.payload['legalEntity']),
      text(' : '),
      grouping(fact.payload['from']),
      text(' ne vaudra pas, '),
      grouping(fact.payload['to']),
      text(' reste en vigueur'),
    ],
    ['subjectLabel', 'legalEntity', 'from', 'to', 'effectiveAt'],
  );

/**
 * « a signalé la facture regroupée de « Le Bistrot », du 5 au 11 octobre
 * 2026 : « refus » » — la facture carte regroupée n'est pas partie à sa
 * clôture (`plan-facture-carte-regroupee.md`, § 8.3) ; jamais un montant.
 */
const payerCardGroupedInvoiceBlocked: Phrase = (fact) => {
  const period = fact.payload['periodLabel'];
  const message = fact.payload['message'];
  return byActor(
    fact,
    [
      text('a signalé la facture regroupée des paiements par carte de '),
      ...payer(fact),
      text(' chez '),
      ...cite(ENTITY[''], fact.payload['legalEntity']),
      text(', '),
      value(typeof period === 'string' ? period : '—'),
      text(' (clôture du '),
      inUnit('instant', fact.payload['periodClosesAt']),
      text(') : « '),
      value(typeof message === 'string' ? message : '—'),
      text(' »'),
    ],
    ['subjectLabel', 'legalEntity', 'periodClosesAt', 'periodLabel', 'message'],
  );
};

export const BILLING_MODE_PHRASES = {
  'legal_entity.billing_mode_dates_changed': billingModeDatesChanged,
  'payer.billing_mode_changed': payerBillingModeChanged,
  'payer.collection_means_changed': payerCollectionMeansChanged,
  'payer.ledger_code_assigned': payerLedgerCodeAssigned,
  'payer.card_invoicing_changed': payerCardInvoicingChanged,
  'payer.card_invoicing_cancelled': payerCardInvoicingCancelled,
  'payer.card_grouped_invoice_blocked': payerCardGroupedInvoiceBlocked,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
