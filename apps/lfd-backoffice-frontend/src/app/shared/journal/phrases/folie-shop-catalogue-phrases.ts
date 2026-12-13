import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import type { Noun, Phrase } from '../phrase';

import { onSubject } from './referential-support';

/**
 * **Le référentiel du catalogue de la Folie Shop** — grilles de tailles et
 * couleurs (`documentation/folie-shop/plan-catalogue.md`, § 5.1, § 5.2). La
 * phrase nomme le geste et la grille ou la couleur ; le code de la taille,
 * l'avant et l'après passent au détail.
 */
const SIZE_CHART: Noun = { the: 'la grille de tailles', a: 'une grille de tailles' };
const COLOUR: Noun = { the: 'la couleur', a: 'une couleur' };

export const FOLIE_SHOP_CATALOGUE_PHRASES = {
  'folie_shop_size_chart.declared': onSubject('a déclaré', SIZE_CHART),
  'folie_shop_size_chart.renamed': onSubject('a renommé', SIZE_CHART),
  'folie_shop_size_chart.size_added': onSubject('a ajouté une taille à', SIZE_CHART),
  'folie_shop_size_chart.sizes_reordered': onSubject('a rangé les tailles de', SIZE_CHART),
  'folie_shop_size_chart.size_retired': onSubject('a retiré une taille de', SIZE_CHART),
  'folie_shop_size_chart.size_restored': onSubject('a restauré une taille de', SIZE_CHART),
  'folie_shop_size_chart.measurements_set': onSubject('a mis à jour les mesures de', SIZE_CHART),
  'folie_shop_size_chart.archived': onSubject('a archivé', SIZE_CHART),
  'folie_shop_size_chart.restored': onSubject('a restauré', SIZE_CHART),
  'folie_shop_size_chart.deleted': onSubject('a supprimé', SIZE_CHART),
  'folie_shop_colour.declared': onSubject('a déclaré', COLOUR),
  'folie_shop_colour.renamed': onSubject('a renommé', COLOUR),
  'folie_shop_colour.hex_changed': onSubject('a changé la pastille de', COLOUR),
  'folie_shop_colour.archived': onSubject('a archivé', COLOUR),
  'folie_shop_colour.restored': onSubject('a restauré', COLOUR),
  'folie_shop_colour.deleted': onSubject('a supprimé', COLOUR),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
