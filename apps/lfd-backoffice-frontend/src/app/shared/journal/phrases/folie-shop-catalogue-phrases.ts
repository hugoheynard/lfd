import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import type { Noun, Phrase } from '../phrase';

import { onSubject } from './referential-support';

/**
 * **Le catalogue de la Folie Shop** — grilles de tailles, couleurs et
 * catégories (`documentation/folie-shop/plan-catalogue.md`, § 5.1 à 5.3). La
 * phrase nomme le geste et la grille, la couleur ou la catégorie ; le code de
 * la taille, l'avant et l'après passent au détail.
 */
const SIZE_CHART: Noun = { the: 'la grille de tailles', a: 'une grille de tailles' };
const COLOUR: Noun = { the: 'la couleur', a: 'une couleur' };
const CATEGORY: Noun = { the: 'la catégorie', a: 'une catégorie' };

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
  'folie_shop_category.declared': onSubject('a déclaré', CATEGORY),
  'folie_shop_category.renamed': onSubject('a renommé', CATEGORY),
  'folie_shop_category.template_changed': onSubject('a changé le gabarit de', CATEGORY),
  'folie_shop_category.moved': onSubject('a déplacé', CATEGORY),
  'folie_shop_category.rank_changed': onSubject('a changé le rang de', CATEGORY),
  'folie_shop_category.slug_changed': onSubject("a changé l'adresse de", CATEGORY),
  'folie_shop_category.seo_changed': onSubject('a changé le référencement de', CATEGORY),
  'folie_shop_category.archived': onSubject('a archivé', CATEGORY),
  'folie_shop_category.restored': onSubject('a restauré', CATEGORY),
  'folie_shop_category.deleted': onSubject('a supprimé', CATEGORY),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
