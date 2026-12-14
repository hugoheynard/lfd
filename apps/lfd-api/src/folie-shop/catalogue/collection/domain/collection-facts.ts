import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits de la collection, sous le sujet `folie_shop_collection`. Des
 * valeurs écrites : elles gardent leur nom (`plan-catalogue.md`, § 6.1).
 */
export const COLLECTION_FACTS = {
  declared: "folie_shop_collection.declared",
  renamed: "folie_shop_collection.renamed",
  slugChanged: "folie_shop_collection.slug_changed",
  productAdded: "folie_shop_collection.product_added",
  productRemoved: "folie_shop_collection.product_removed",
  reordered: "folie_shop_collection.reordered",
  scheduled: "folie_shop_collection.scheduled",
  coverChanged: "folie_shop_collection.cover_changed",
  seoChanged: "folie_shop_collection.seo_changed",
  archived: "folie_shop_collection.archived",
  restored: "folie_shop_collection.restored",
  deleted: "folie_shop_collection.deleted",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const COLLECTION_SUBJECT = "folie_shop_collection";
