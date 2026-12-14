import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import type { Noun, Phrase } from '../phrase';

import { onSubject } from './referential-support';

/**
 * **Le catalogue de la Folie Shop** — grilles de tailles, couleurs,
 * catégories, produits et déclinaisons, collections
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.1 à 5.11). La phrase
 * nomme le geste et son sujet (une déclinaison par son SKU) ; le code de la
 * taille, l'avant et l'après, le prix passent au détail.
 */
const SIZE_CHART: Noun = { the: 'la grille de tailles', a: 'une grille de tailles' };
const COLOUR: Noun = { the: 'la couleur', a: 'une couleur' };
const CATEGORY: Noun = { the: 'la catégorie', a: 'une catégorie' };
const PRODUCT: Noun = { the: 'le produit', a: 'un produit' };
const VARIANT: Noun = { the: 'la déclinaison', a: 'une déclinaison' };
const COLLECTION: Noun = { the: 'la collection', a: 'une collection' };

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
  'folie_shop_product.drafted': onSubject('a créé', PRODUCT),
  'folie_shop_product.renamed': onSubject('a renommé', PRODUCT),
  'folie_shop_product.moved': onSubject('a changé la catégorie de', PRODUCT),
  'folie_shop_product.axes_declared': onSubject('a changé les axes de', PRODUCT),
  'folie_shop_product.default_variant_changed': onSubject(
    'a changé la déclinaison par défaut de',
    PRODUCT,
  ),
  'folie_shop_product.production_reference_changed': onSubject(
    'a changé la référence de modèle de',
    PRODUCT,
  ),
  'folie_shop_product.garment_changed': onSubject('a changé la fiche textile de', PRODUCT),
  'folie_shop_product.fit_changed': onSubject('a changé la coupe de', PRODUCT),
  'folie_shop_product.gallery_changed': onSubject('a changé la galerie de', PRODUCT),
  'folie_shop_product.colour_media_changed': onSubject(
    "a changé les images d'une couleur de",
    PRODUCT,
  ),
  'folie_shop_product.slug_changed': onSubject("a changé l'adresse de", PRODUCT),
  'folie_shop_product.seo_changed': onSubject('a changé le référencement de', PRODUCT),
  'folie_shop_product.published': onSubject('a mis en ligne', PRODUCT),
  'folie_shop_product.unpublished': onSubject('a dépublié', PRODUCT),
  'folie_shop_product.archived': onSubject('a archivé', PRODUCT),
  'folie_shop_product.restored': onSubject('a restauré', PRODUCT),
  'folie_shop_product.deleted': onSubject('a supprimé', PRODUCT),
  'folie_shop_collection.declared': onSubject('a déclaré', COLLECTION),
  'folie_shop_collection.renamed': onSubject('a renommé', COLLECTION),
  'folie_shop_collection.slug_changed': onSubject("a changé l'adresse de", COLLECTION),
  'folie_shop_collection.product_added': onSubject('a ajouté un produit à', COLLECTION),
  'folie_shop_collection.product_removed': onSubject('a retiré un produit de', COLLECTION),
  'folie_shop_collection.reordered': onSubject("a changé l'ordre des produits de", COLLECTION),
  'folie_shop_collection.scheduled': onSubject("a programmé l'affichage de", COLLECTION),
  'folie_shop_collection.cover_changed': onSubject('a changé la couverture de', COLLECTION),
  'folie_shop_collection.seo_changed': onSubject('a changé le référencement de', COLLECTION),
  'folie_shop_collection.archived': onSubject('a archivé', COLLECTION),
  'folie_shop_collection.restored': onSubject('a restauré', COLLECTION),
  'folie_shop_collection.deleted': onSubject('a supprimé', COLLECTION),
  'folie_shop_variant.added': onSubject('a ajouté', VARIANT),
  'folie_shop_variant.price_changed': onSubject('a changé le prix de', VARIANT),
  'folie_shop_variant.discontinued': onSubject('a arrêté', VARIANT),
  'folie_shop_variant.reactivated': onSubject('a réactivé', VARIANT),
  'folie_shop_variant.deleted': onSubject('a supprimé', VARIANT),
  'folie_shop_variant.package_changed': onSubject('a changé le colis de', VARIANT),
  'folie_shop_variant.barcode_changed': onSubject('a changé le code-barres de', VARIANT),
  'folie_shop_variant.supplier_reference_changed': onSubject(
    'a changé la référence fournisseur de',
    VARIANT,
  ),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
