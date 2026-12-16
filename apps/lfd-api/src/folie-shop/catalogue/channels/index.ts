/**
 * La porte du catalogue de la Folie Shop (`documentation/folie-shop/plan-catalogue.md`,
 * § 6) : ce qu'il sait répondre et ce qu'il annonce, pour la boutique, le
 * panier, le stock, la commande et la promotion. Aucun d'eux ne lit les
 * tables du catalogue : ils demandent une lecture ici, ou écoutent un fait.
 *
 * Ce fichier ne fait que réexporter. Les médias ont leur canal à part
 * (`channels/media/`), que la médiathèque lit.
 */

/**
 * ## Ce que le catalogue sait répondre
 *
 * Un port étroit par question, chacun implémenté sur les tables du
 * catalogue, en un nombre de requêtes qui ne grandit pas avec le lot.
 */
/** La fiche d'un produit en ligne par son adresse, ou la redirection d'une ancienne (la boutique). */
export { PublishedProductReader } from "./published-product.reader.js";
export type {
  PublishedProductLookup,
  PublishedProductView,
  PublishedVariantView,
} from "./published-product.reader.js";
/** Une catégorie ou une collection filtrée, triée, comptée par valeur de filtre (la boutique). */
export { LISTING_PAGE_MAX, ListingReader } from "./listing.reader.js";
export type {
  FacetCount,
  ListingFacets,
  ListingFilters,
  ListingPage,
  ListingQuery,
  ListingScope,
  ListingSort,
  ProductCard,
} from "./listing.reader.js";
/** Une collection montrée maintenant, ses produits en ligne dans l'ordre choisi (la boutique). */
export { PublishedCollectionReader } from "./published-collection.reader.js";
export type {
  PublishedCollectionLookup,
  PublishedCollectionView,
} from "./published-collection.reader.js";
/** Par lot de SKU et un instant : le plus bas prix des 30 jours précédents (la promotion). */
export { ReferencePriceReader } from "./reference-price.reader.js";
/** Par lot de SKU : ce que la commande copie au moment de la vente (la commande). */
export { VariantSnapshotReader } from "./variant-snapshot.reader.js";
export type { VariantSnapshot } from "./variant-snapshot.reader.js";
/** Par lot de SKU : existe, active, produit en ligne (le panier, le stock). */
export { SellableVariantsReader } from "./sellable-variants.reader.js";
export type { Sellability } from "./sellable-variants.reader.js";
/** Par lot de SKU : produit, catégorie, taille, couleur, référence fournisseur (le stock, les achats). */
export { VariantClassificationReader } from "./variant-classification.reader.js";
export type { VariantClassification } from "./variant-classification.reader.js";
/** Le nom, la taille et la couleur à côté de chaque SKU d'une lecture (le stock, les achats). */
export { articleLabeller } from "./article-label.js";
export type { ArticleLabel, Labelled, Labeller, WithLabelled } from "./article-label.js";
/** Par lot de SKU : ceux d'un produit archivé (le stock, qui en garde). */
export { ArchivedVariantsReader } from "./archived-variants.reader.js";
/** Tout ce qui est à vendre ou à préparer : les déclinaisons actives (le stock, « sans stock »). */
export { ActiveVariantsReader } from "./active-variants.reader.js";
export type { ActiveVariant } from "./active-variants.reader.js";
export type { NamedVariant } from "./archived-variants.reader.js";
/** Les SKU en service d'un produit (le stock, qui pose un seuil par produit). */
export { ProductSkusReader } from "./product-skus.reader.js";
/** Par lot de produits : leurs déclinaisons et leurs tailles (les achats, qui planifient une saison). */
export { ProductVariantsReader } from "./product-variants.reader.js";
export type { ProductVariant, ProductVariants } from "./product-variants.reader.js";
/** Par lot de catégories : leur nom (les achats, qui tiennent un budget par catégorie). */
export { CategoryNamesReader } from "./category-names.reader.js";
/** Chercher un produit ou une catégorie à planifier, une page à la fois (les achats, sans le droit du catalogue). */
export { CategoryDirectoryReader, ProductDirectoryReader } from "./catalogue-directory.readers.js";
export type {
  DirectoryCategory,
  DirectoryPage,
  DirectoryProduct,
  ProductDirectorySearch,
  DirectorySearch,
} from "./catalogue-directory.readers.js";
export type { LocalizedText } from "../shared/domain/localized-text.js";
/** Par lot de codes lus : le SKU qu'un code-barres ou une étiquette désigne (le stock). */
export { VariantByBarcodeReader } from "./variant-by-barcode.reader.js";

/**
 * ## Ce que le catalogue tient de la norme
 *
 * La liste fermée des pays ISO 3166-1 : les achats y confrontent le pays
 * d'un fournisseur, comme le catalogue celui d'une fiche.
 */
export { ISO_COUNTRIES } from "../product/domain/value-objects/iso-countries.js";

/**
 * ## Ce que le catalogue annonce
 *
 * Ses faits durables, écrits dans la boîte d'envoi dans la transaction de
 * l'état ; un abonné s'y branche par `@DurableHandler`, jamais par le bus en
 * mémoire.
 */
export { CATALOGUE_DURABLE_FACTS } from "./catalogue-facts.js";
export type {
  CatalogueDurableFactType,
  ProductFactPayload,
  VariantFactPayload,
} from "./catalogue-facts.js";
