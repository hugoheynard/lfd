import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits de la catégorie, sous le sujet `folie_shop_category`. Des valeurs
 * écrites : elles gardent leur nom (`plan-catalogue.md`, § 6.1).
 */
export const CATEGORY_FACTS = {
  declared: "folie_shop_category.declared",
  renamed: "folie_shop_category.renamed",
  templateChanged: "folie_shop_category.template_changed",
  moved: "folie_shop_category.moved",
  rankChanged: "folie_shop_category.rank_changed",
  slugChanged: "folie_shop_category.slug_changed",
  seoChanged: "folie_shop_category.seo_changed",
  archived: "folie_shop_category.archived",
  restored: "folie_shop_category.restored",
  deleted: "folie_shop_category.deleted",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const CATEGORY_SUBJECT = "folie_shop_category";
