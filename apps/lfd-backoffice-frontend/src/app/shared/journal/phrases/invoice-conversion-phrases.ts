import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import { count } from '../payload-read';
import { byActor, inUnit, subjectLabelOf, text, value, valueIn, type Phrase } from '../phrase';
import { V1_PROOF_LEVEL } from '../values/accounting-values';

/**
 * **La conversion des factures v1** (
 * `documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 5.1) —
 * l'ouverture de l'interrupteur et chaque pièce convertie. Plus rien ne les
 * émet : ces phrases relisent les faits écrits.
 */

/** « … a ouvert la conversion des factures v1 jusqu'au … ». */
const opened: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a ouvert la conversion des factures v1 jusqu’au '),
      inUnit('instant', fact.payload['expiresAt']),
    ],
    ['subjectLabel', 'expiresAt'],
  );

/** « … a converti la facture « FA-… » au corps v2 (prouvée à l'octet) ». */
const converted: Phrase = (fact) => {
  const images = count(fact.payload['differingImages']) ?? 0;
  return byActor(
    fact,
    [
      text('a converti la facture '),
      value(subjectLabelOf(fact) ?? '—'),
      text(' au corps v2 ('),
      valueIn(V1_PROOF_LEVEL, fact.payload['proofLevel'], { inSentence: true }),
      ...(images > 0 ? [text(`, ${String(images)} image(s) différente(s)`)] : []),
      text(')'),
    ],
    ['subjectLabel', 'proofLevel', 'differingImages'],
  );
};

export const INVOICE_CONVERSION_PHRASES = {
  'invoice.v1_conversion_opened': opened,
  'invoice.body_converted': converted,
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
