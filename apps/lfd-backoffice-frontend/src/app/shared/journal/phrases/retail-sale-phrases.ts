import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import {
  byActor,
  cite,
  inUnit,
  said,
  subject,
  subjectLabelOf,
  text,
  type Noun,
  type Phrase,
  type PhraseFact,
  type Segment,
} from '../phrase';

/**
 * **Les ventes aux particuliers**, telles que la comptabilité les enregistre.
 * Au passif pour la vente et ses mouvements : le système les écrit au solde,
 * personne ne les saisit. La vente passée, la date de départ et la facture, elles,
 * sont des gestes.
 */

/** « la commande ORD-142 », liée à sa fiche ; « une commande » sans libellé. */
function order(fact: PhraseFact): Segment[] {
  const label = subjectLabelOf(fact);
  return label === null ? [text('une commande')] : [text('la commande '), subject(fact, label)];
}

const THE_INVOICE: Noun = { the: 'la facture', a: 'une facture' };

const recorded: Phrase = (fact) =>
  said(
    [
      text('La vente de '),
      ...order(fact),
      text(' a été enregistrée en comptabilité : '),
      inUnit('cents', fact.payload['ttcCents']),
      text(' TTC, livrée le '),
      inUnit('day', fact.payload['settledOn']),
    ],
    ['subjectLabel', 'ttcCents', 'settledOn'],
  );

const recordedByHand: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a enregistré à la main la vente passée de '),
      ...order(fact),
      text(' : '),
      inUnit('cents', fact.payload['ttcCents']),
      text(' TTC, livrée le '),
      inUnit('day', fact.payload['settledOn']),
    ],
    ['subjectLabel', 'ttcCents', 'settledOn'],
  );

const refunded: Phrase = (fact) =>
  said(
    [
      text('Un remboursement de '),
      inUnit('cents', fact.payload['amountCents']),
      text(' a été retiré de la vente de '),
      ...order(fact),
    ],
    ['subjectLabel', 'amountCents'],
  );

const refundCancelled: Phrase = (fact) =>
  said(
    [
      text('Un remboursement de '),
      inUnit('cents', fact.payload['amountCents']),
      text(' a échoué après coup : il est rendu à la vente de '),
      ...order(fact),
    ],
    ['subjectLabel', 'amountCents'],
  );

const unrecorded: Phrase = (fact) =>
  said(
    [
      text('La vente de '),
      ...order(fact),
      text(' reste à reprendre en comptabilité : '),
      text(typeof fact.payload['message'] === 'string' ? fact.payload['message'] : '—'),
    ],
    ['subjectLabel', 'message'],
  );

const invoiceIssued: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a établi, à la demande du client, '),
      ...cite(THE_INVOICE, fact.payload['invoice']),
      text(' de '),
      ...order(fact),
      text(' : '),
      inUnit('cents', fact.payload['totalCents']),
      text(' TTC'),
    ],
    ['subjectLabel', 'invoice', 'totalCents'],
  );

const startSet: Phrase = (fact) => {
  const label = subjectLabelOf(fact);
  const entity =
    label === null ? [text('une société')] : [text('« '), subject(fact, label), text(' »')];
  return byActor(
    fact,
    fact.payload['startsOn'] === null
      ? [text('a retiré la date de départ des ventes aux particuliers de '), ...entity]
      : [
          text('a fixé la date de départ des ventes aux particuliers de '),
          ...entity,
          text(' au '),
          inUnit('day', fact.payload['startsOn']),
        ],
    ['subjectLabel', 'startsOn'],
  );
};

export const RETAIL_SALE_PHRASES = {
  'order.retail_sale_recorded': recorded,
  'order.retail_sale_recorded_by_hand': recordedByHand,
  'order.retail_sale_refunded': refunded,
  'order.retail_sale_refund_cancelled': refundCancelled,
  'order.retail_sale_unrecorded': unrecorded,
  'order.retail_invoice_issued': invoiceIssued,
  'legal_entity.retail_sales_start_set': startSet,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
