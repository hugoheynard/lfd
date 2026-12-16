/**
 * **Les faits durables du catalogue** (`plan-catalogue.md`, § 6) : écrits
 * dans la boîte d'envoi de la plateforme, dans la transaction de l'état, et
 * livrés à chaque `@DurableHandler` qui s'y abonne. Un fait que personne
 * n'écoute encore reste écrit, sans livraison : il ne retient rien. Leur nom
 * est celui du fait au journal : une valeur écrite, qui ne se renomme pas.
 *
 * Pas de `collection.published` : une collection n'a pas de geste
 * « publier », sa visibilité se déduit de son statut et de sa fenêtre au
 * `Clock` (`PublishedCollectionReader`).
 */
export const CATALOGUE_DURABLE_FACTS = {
  productPublished: "folie_shop_product.published",
  productUnpublished: "folie_shop_product.unpublished",
  productSlugChanged: "folie_shop_product.slug_changed",
  productArchived: "folie_shop_product.archived",
  variantAdded: "folie_shop_variant.added",
  variantPriceChanged: "folie_shop_variant.price_changed",
  variantDiscontinued: "folie_shop_variant.discontinued",
  variantReactivated: "folie_shop_variant.reactivated",
  collectionReordered: "folie_shop_collection.reordered",
} as const;

export type CatalogueDurableFactType =
  (typeof CATALOGUE_DURABLE_FACTS)[keyof typeof CATALOGUE_DURABLE_FACTS];

/**
 * La charge d'un fait de produit : son identifiant, son nom français et sa
 * catégorie, plus ce que le geste dit (l'adresse et les SKU mis en vente
 * pour `published`, `from` / `to` pour `slug_changed`).
 */
export interface ProductFactPayload {
  readonly subjectId: string;
  readonly subjectLabel: string;
  readonly categoryId: string;
  readonly [detail: string]: unknown;
}

/**
 * La charge d'un fait de déclinaison : son SKU (`subjectLabel`), son produit,
 * sa catégorie, ses trois valeurs d'axe par identifiant ET par libellé
 * français figé au moment du geste, et son prix TTC en centimes.
 */
export interface VariantFactPayload {
  readonly subjectId: string;
  readonly subjectLabel: string;
  readonly productId: string;
  readonly product: string;
  readonly categoryId: string;
  readonly sizeId: string | null;
  readonly colourId: string | null;
  readonly formatId: string | null;
  readonly sizeCode: string | null;
  readonly colour: string | null;
  readonly format: string | null;
  readonly priceCents: number | null;
  readonly [detail: string]: unknown;
}
