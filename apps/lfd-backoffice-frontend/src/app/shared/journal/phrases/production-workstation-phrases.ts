import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import { recordOf } from '../payload-read';
import {
  byActor,
  citedName,
  countOf,
  name,
  subject,
  subjectLabelOf,
  text,
  valueIn,
  type Phrase,
  type PhraseFact,
  type Segment,
} from '../phrase';
import { PRODUCTION_TRACKING_LEVEL } from '../values/orders-values';

/**
 * **Les postes du fournil** — le miroir de `production_workstation.*` dans
 * `@lfd/contracts` (`documentation/fournil/les-postes-du-fournil.md`, § 3.3, W1). Le
 * sujet est le poste et son nom du moment ; l'ordre des fiches et le retour
 * « à ranger » visent la carte entière.
 */
function station(fact: PhraseFact): ReturnType<typeof subject> {
  return subject(fact, subjectLabelOf(fact) ?? 'un poste');
}

/** « Boulangerie, Tourier, Pâtisserie » — les noms dans l'ordre, ou rien. */
function orderOf(raw: unknown): string {
  const names = Array.isArray(raw)
    ? raw.flatMap((cited) => {
        const called = citedName(cited);
        return called === null ? [] : [called];
      })
    : [];
  return names.join(', ');
}

const declared: Phrase = (fact) =>
  byActor(
    fact,
    [text('a ajouté le poste du fournil '), station(fact)],
    ['subjectLabel', 'position'],
  );

const renamed: Phrase = (fact) => {
  const before = recordOf(fact.payload['previous'])?.['name'];
  return byActor(
    fact,
    [
      text('a renommé le poste du fournil '),
      station(fact),
      ...(typeof before === 'string' ? [text(' ; il s’appelait '), name(before)] : []),
    ],
    ['subjectLabel', 'previous'],
  );
};

const reordered: Phrase = (fact) => {
  const order = orderOf(fact.payload['order']);
  return byActor(
    fact,
    [
      text('a réordonné les postes du fournil'),
      ...(order === '' ? [] : [text(' : '), name(order)]),
    ],
    ['subjectLabel', 'order'],
  );
};

const archived: Phrase = (fact) =>
  byActor(fact, [text('a archivé le poste du fournil '), station(fact)], ['subjectLabel']);

const productsPlaced: Phrase = (fact) => {
  const placed = countOf(fact.payload['count'], 'produit', 'produits');
  const target = citedName(fact.payload['workstation']);
  return byActor(
    fact,
    [
      text('a placé '),
      placed ?? text('des produits'),
      ...(target === null ? [text(' « à ranger »')] : [text(' au poste '), subject(fact, target)]),
    ],
    ['subjectLabel', 'workstation', 'skus', 'count'],
  );
};

const productsReordered: Phrase = (fact) => {
  const skus = fact.payload['skus'];
  const reordered = countOf(Array.isArray(skus) ? skus.length : null, 'produit', 'produits');
  return byActor(
    fact,
    [
      text('a réordonné '),
      reordered ?? text('les produits'),
      text(' dans la pile du poste '),
      station(fact),
    ],
    ['subjectLabel', 'skus'],
  );
};

/** « 3 produits » — le compte du fait, ou ce qui en tient lieu. */
function productsOf(fact: PhraseFact): Segment {
  return countOf(fact.payload['count'], 'produit', 'produits') ?? text('des produits');
}

const workstationAdded: Phrase = (fact) =>
  byActor(
    fact,
    [text('a ajouté le poste '), station(fact), text(' à '), productsOf(fact)],
    ['subjectLabel', 'workstation', 'skus', 'count', 'finishingSkus'],
  );

const workstationRemoved: Phrase = (fact) =>
  byActor(
    fact,
    [text('a retiré le poste '), station(fact), text(' de '), productsOf(fact)],
    ['subjectLabel', 'workstation', 'skus', 'count', 'unplacedSkus'],
  );

const finishingSet: Phrase = (fact) => {
  const sku = fact.payload['sku'];
  const before = citedName(recordOf(fact.payload['previous'])?.['workstation']);
  return byActor(
    fact,
    [
      text('a désigné le poste '),
      station(fact),
      text(' pour finir '),
      typeof sku === 'string' ? name(sku) : text('un produit'),
      ...(before === null ? [] : [text(' ; c’était '), name(before)]),
    ],
    ['subjectLabel', 'workstation', 'sku', 'previous'],
  );
};

/** Le niveau propre, ou `null` : le poste suit le fournil. */
function ownLevel(raw: unknown): Segment | null {
  return raw === null || raw === undefined
    ? null
    : valueIn(PRODUCTION_TRACKING_LEVEL, raw, { inSentence: true });
}

const trackingLevelSet: Phrase = (fact) => {
  const now = ownLevel(fact.payload['trackingLevel']);
  const before = ownLevel(recordOf(fact.payload['previous'])?.['trackingLevel']);
  return byActor(
    fact,
    [
      ...(now === null
        ? [text('a remis le poste '), station(fact), text(' au niveau de suivi du fournil')]
        : [text('a réglé le suivi du poste '), station(fact), text(' : '), now]),
      ...(before === null ? [text(' ; il suivait le fournil')] : [text(' ; c’était '), before]),
    ],
    ['subjectLabel', 'trackingLevel', 'previous'],
  );
};

export const PRODUCTION_WORKSTATION_PHRASES = {
  'production_workstation.declared': declared,
  'production_workstation.renamed': renamed,
  'production_workstation.reordered': reordered,
  'production_workstation.archived': archived,
  'production_workstation.products_placed': productsPlaced,
  'production_workstation.products_reordered': productsReordered,
  'production_workstation.products_workstation_added': workstationAdded,
  'production_workstation.products_workstation_removed': workstationRemoved,
  'production_workstation.finishing_workstation_set': finishingSet,
  'production_workstation.tracking_level_set': trackingLevelSet,
} satisfies Partial<Record<JournalFactType, Phrase>>;
