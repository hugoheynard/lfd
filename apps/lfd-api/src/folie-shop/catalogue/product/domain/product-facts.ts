import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits du produit et de ses déclinaisons, sous les sujets
 * `folie_shop_product` et `folie_shop_variant`. Des valeurs écrites : elles
 * gardent leur nom (`plan-catalogue.md`, § 6, § 6.1).
 */
export const PRODUCT_FACTS = {
  drafted: "folie_shop_product.drafted",
  renamed: "folie_shop_product.renamed",
  moved: "folie_shop_product.moved",
  axesDeclared: "folie_shop_product.axes_declared",
  defaultVariantChanged: "folie_shop_product.default_variant_changed",
  productionReferenceChanged: "folie_shop_product.production_reference_changed",
  garmentChanged: "folie_shop_product.garment_changed",
  fitChanged: "folie_shop_product.fit_changed",
  galleryChanged: "folie_shop_product.gallery_changed",
  colourMediaChanged: "folie_shop_product.colour_media_changed",
  slugChanged: "folie_shop_product.slug_changed",
  seoChanged: "folie_shop_product.seo_changed",
  published: "folie_shop_product.published",
  unpublished: "folie_shop_product.unpublished",
  archived: "folie_shop_product.archived",
  restored: "folie_shop_product.restored",
  deleted: "folie_shop_product.deleted",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const VARIANT_FACTS = {
  added: "folie_shop_variant.added",
  priceChanged: "folie_shop_variant.price_changed",
  discontinued: "folie_shop_variant.discontinued",
  reactivated: "folie_shop_variant.reactivated",
  deleted: "folie_shop_variant.deleted",
  packageChanged: "folie_shop_variant.package_changed",
  barcodeChanged: "folie_shop_variant.barcode_changed",
  supplierReferenceChanged: "folie_shop_variant.supplier_reference_changed",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const PRODUCT_SUBJECT = "folie_shop_product";
export const VARIANT_SUBJECT = "folie_shop_variant";
