import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import {
  cite,
  inUnit,
  said,
  subject,
  subjectLabelOf,
  text,
  valueIn,
  type Noun,
  type Phrase,
  type PhraseFact,
  type Segment,
} from '../phrase';
import {
  REFUND_NOT_CREDITED,
  REFUND_REJECTION,
  REFUND_STATUS,
  SHORTFALL_REFUND_CAUSE,
} from '../values/orders-values';

/**
 * **Les remboursements Stripe constatés** (plan
 * `facture-carte-et-remboursements.md`), et ce que la facture
 * carte en fait (lots E5a, E5b : facture signalée, remboursement sans avoir) — familles
 * `ordersAndProduction` (`order.refund_*`) et `accounting`
 * (`payment_refund.unmatched`). À part de `orders-phrases.ts`, qui dépasse
 * déjà la taille d'un fichier.
 *
 * Au **passif** : le geste a été fait dans le tableau de bord Stripe, le
 * système ne fait que le constater — l'auteur de la ligne n'est pas celui du
 * remboursement.
 */

/** « la commande CMD-142 », liée à sa fiche ; « une commande » sans libellé. */
function order(fact: PhraseFact): Segment[] {
  const label = subjectLabelOf(fact);
  return label === null ? [text('une commande')] : [text('la commande '), subject(fact, label)];
}

const refundRecorded: Phrase = (fact) =>
  said(
    [
      text('Un remboursement Stripe de '),
      inUnit('cents', fact.payload['amountCents']),
      text(' a été constaté sur '),
      ...order(fact),
      text(' ('),
      valueIn(REFUND_STATUS, fact.payload['status'], { inSentence: true }),
      text(') — remboursé au total : '),
      inUnit('cents', fact.payload['refundedCents']),
    ],
    ['subjectLabel', 'amountCents', 'status', 'refundedCents'],
  );

const fullyRefunded: Phrase = (fact) =>
  said(
    [
      text('Les remboursements Stripe atteignent le total de '),
      ...order(fact),
      text(' : elle est remboursée en totalité ('),
      inUnit('cents', fact.payload['refundedCents']),
      text(')'),
    ],
    ['subjectLabel', 'refundedCents'],
  );

const refundRejected: Phrase = (fact) =>
  said(
    [
      text('Un remboursement Stripe de '),
      inUnit('cents', fact.payload['amountCents']),
      text(' n’a pas été noté sur '),
      ...order(fact),
      text(' : '),
      valueIn(REFUND_REJECTION, fact.payload['reason'], { inSentence: true }),
    ],
    ['subjectLabel', 'amountCents', 'reason'],
  );

const refundUnmatched: Phrase = (fact) =>
  said(
    [
      text('Un remboursement Stripe de '),
      inUnit('cents', fact.payload['amountCents']),
      text(' du '),
      inUnit('instant', fact.payload['refundedAt']),
      text(' porte sur un paiement qu’aucune commande ne connaît ('),
      valueIn(REFUND_STATUS, fact.payload['status'], { inSentence: true }),
      text(')'),
    ],
    ['amountCents', 'refundedAt', 'status'],
  );

const PAYMENT_LINK: Noun = { the: 'le lien de paiement', a: 'un lien de paiement' };

/** Un remboursement rattaché à une demande de paiement libre payée par lien : elle ne change pas d'état. */
const paymentLinkRefunded: Phrase = (fact) => {
  const client = subjectLabelOf(fact);
  return said(
    [
      text('Un remboursement de '),
      inUnit('cents', fact.payload['amountCents']),
      text(' a été constaté sur '),
      ...cite(PAYMENT_LINK, fact.payload['paymentLink']),
      ...(client === null
        ? [text(' d’un client')]
        : [text(' du client « '), subject(fact, client), text(' »')]),
      text(' ('),
      valueIn(REFUND_STATUS, fact.payload['status'], { inSentence: true }),
      text(') — remboursé au total : '),
      inUnit('cents', fact.payload['refundedCents']),
    ],
    ['subjectLabel', 'paymentLink', 'amountCents', 'status', 'refundedCents'],
  );
};

const ON_INVOICE: Noun = { the: 'sur la facture', a: 'sur une facture' };

const refundNotCredited: Phrase = (fact) =>
  said(
    [
      text('Un remboursement Stripe de '),
      inUnit('cents', fact.payload['amountCents']),
      text(' sur '),
      ...order(fact),
      text(' reste sans avoir automatique '),
      ...cite(ON_INVOICE, fact.payload['invoice']),
      text(' : '),
      valueIn(REFUND_NOT_CREDITED, fact.payload['reason'], { inSentence: true }),
    ],
    ['subjectLabel', 'amountCents', 'invoice', 'reason'],
  );

const cardInvoiceBlocked: Phrase = (fact) =>
  said(
    [
      text('La facture carte de '),
      ...order(fact),
      text(' n’a pas pu être émise : '),
      text(typeof fact.payload['message'] === 'string' ? fact.payload['message'] : '—'),
    ],
    ['subjectLabel', 'message'],
  );

/**
 * Lot C4 : un essai d'émettre le remboursement demandé n'a pas rendu
 * l'argent. Le code de l'échec reste au détail : il se lit, il ne se traduit pas.
 */
const refundAttemptFailed: Phrase = (fact) =>
  said(
    [
      text('Un essai de remboursement de '),
      ...order(fact),
      text(' n’a pas abouti chez Stripe ('),
      text(typeof fact.payload['failure'] === 'string' ? fact.payload['failure'] : '—'),
      text(')'),
    ],
    ['subjectLabel', 'failure'],
  );

/** Lot C4 : Stripe a rendu un autre montant que celui promis à l'annulation. */
const refundIssued: Phrase = (fact) =>
  said(
    [
      text('Stripe a remboursé '),
      inUnit('cents', fact.payload['issuedCents']),
      text(' sur '),
      ...order(fact),
      text(', au lieu des '),
      inUnit('cents', fact.payload['announcedCents']),
      text(' annoncés à l’annulation'),
    ],
    ['subjectLabel', 'issuedCents', 'announcedCents'],
  );

/**
 * Plan E9, § 4.4 : au solde, le reste d'un départ incomplet n'a pas pu être
 * demandé à la carte — écrit par la machine. La fiche commande offre
 * « Rembourser le reste » quand la cause se répare.
 */
const shortfallRefundBlocked: Phrase = (fact) => {
  const amount = fact.payload['amountCents'];
  return said(
    [
      text('Le reste du départ incomplet de '),
      ...order(fact),
      ...(typeof amount === 'number' ? [text(' ('), inUnit('cents', amount), text(')')] : []),
      text(' n’a pas été remboursé sur la carte : '),
      valueIn(SHORTFALL_REFUND_CAUSE, fact.payload['cause'], { inSentence: true }),
      ...(fact.payload['stoppedAmount'] === true
        ? [text(' — un remboursement arrêté attend « Relancer » ou « Réglé autrement »')]
        : []),
    ],
    ['subjectLabel', 'amountCents', 'cause', 'stoppedAmount'],
  );
};

export const REFUND_PHRASES = {
  'order.refund_recorded': refundRecorded,
  'order.fully_refunded': fullyRefunded,
  'order.refund_rejected': refundRejected,
  'payment_refund.unmatched': refundUnmatched,
  'payment_link.refunded': paymentLinkRefunded,
  'order.refund_not_credited': refundNotCredited,
  'order.card_invoice_blocked': cardInvoiceBlocked,
  'order.refund_attempt_failed': refundAttemptFailed,
  'order.refund_issued': refundIssued,
  'order.shortfall_refund_blocked': shortfallRefundBlocked,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
