import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import { recordOf, strings } from '../payload-read';
import {
  byActor,
  countOf,
  fromTo,
  text,
  valueIn,
  whatChanged,
  type Noun,
  type Phrase,
} from '../phrase';
import { OPERATION_AUDIENCE } from '../values/referential-values';

import { onSubject, onSubjectChanges, saidName, theSubject } from './referential-support';

/**
 * **Les opérations datées** — Noël, Pâques, la galette (famille
 * `referentialOperations` du catalogue des faits, lot 1 du plan
 * `documentation/operations-datees/architecture-operations-datees.md`, 2026-09-24).
 *
 * Écrites selon le guide en tête de `phrase-registry.ts`. Les dates ne se
 * récitent pas dans la phrase : elle nomme ce qui a bougé, le détail dit les
 * valeurs, en heure de Paris par leur unité (`instant`, `day`).
 */

const OPERATION: Noun = { the: 'l’opération', a: 'une opération' };
const OF_OPERATION: Noun = { the: 'de l’opération', a: 'd’une opération' };

/** « Colette Martin a préparé l'opération « Noël 2026 » ». Le détail dit les dates. */
const prepared: Phrase = (fact) =>
  byActor(
    fact,
    [text('a préparé '), ...theSubject(fact, OPERATION)],
    ['subjectLabel', ...saidName(fact.payload, 'name')],
  );

/** « … a redaté l'opération « Noël 2026 » : clôture des commandes ». */
const rescheduled: Phrase = (fact) =>
  byActor(
    fact,
    [
      text('a redaté '),
      ...theSubject(fact, OPERATION),
      ...whatChanged(fact.payload['changes'], fact.type),
    ],
    ['subjectLabel'],
  );

/** « … a passé la clientèle de l'opération « Noël 2026 » de « Professionnels » à « Particuliers » ». */
const audienceChanged: Phrase = (fact) => {
  const change = recordOf(fact.payload['audience']);
  const quoted = (raw: unknown) => [text('« '), valueIn(OPERATION_AUDIENCE, raw), text(' »')];
  return byActor(
    fact,
    [
      text('a passé la clientèle '),
      ...theSubject(fact, OF_OPERATION),
      ...(change === null
        ? []
        : [text(' '), ...fromTo(quoted(change['from']), quoted(change['to']))]),
    ],
    ['subjectLabel', ...(change === null ? [] : ['audience'])],
  );
};

/** « … a composé la sélection de l'opération « Noël 2026 » : 4 articles ». Le détail dit lesquels. */
const selectionSaved: Phrase = (fact) => {
  const after = recordOf(fact.payload['skus'])?.['to'];
  const size = after === undefined ? null : countOf(strings(after).length, 'article', 'articles');
  return byActor(
    fact,
    [
      text('a composé la sélection '),
      ...theSubject(fact, OF_OPERATION),
      ...(size === null ? [] : [text(' : '), size]),
    ],
    ['subjectLabel'],
  );
};

/**
 * **Les mêmes gestes, tenus au commerce** (`catalog_operation.*`, famille
 * `commerce`, plan `documentation/operations-datees/plan-l-operation-passe-au-commerce.md`,
 * lot 1). Ici et non dans `commerce-phrases.ts` : ce sont les phrases des
 * opérations, qui changent de maison sans changer de mots. Masquer et
 * afficher sont propres au commerce — l'ancienne surcharge de la réception.
 */
export const COMMERCE_OPERATION_PHRASES = {
  'catalog_operation.prepared': prepared,
  'catalog_operation.edited': onSubjectChanges(OPERATION),
  'catalog_operation.rescheduled': rescheduled,
  'catalog_operation.audience_changed': audienceChanged,
  'catalog_operation.hidden': onSubject('a masqué', OPERATION),
  'catalog_operation.shown': onSubject('a de nouveau affiché', OPERATION),
  'catalog_operation.selection_saved': selectionSaved,
  'catalog_operation.archived': onSubject('a archivé', OPERATION),
  // La migration au commerce (lot 3) : qui l'applique a versé la restriction de
  // la réception dans l'opération ; le détail dit qui avait restreint quoi.
  'catalog_operation.restriction_carried_over': onSubject(
    'a repris au commerce, avec la restriction de la réception,',
    OPERATION,
  ),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;

export const OPERATION_PHRASES = {
  'operation.prepared': prepared,
  'operation.edited': onSubjectChanges(OPERATION),
  'operation.rescheduled': rescheduled,
  'operation.audience_changed': audienceChanged,
  'operation.selection_saved': selectionSaved,
  'operation.archived': onSubject('a archivé', OPERATION),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
