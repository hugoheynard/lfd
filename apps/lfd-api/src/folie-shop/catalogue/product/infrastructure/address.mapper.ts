import {
  Prisma,
  type FolieShopProduct as ProductRow,
  type FolieShopProductSlug as ProductSlugRow,
} from "../../../../platform/database/client/client.js";
import {
  localizedColumn,
  readOptionalLocalizedColumn,
} from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES, type LocalizedText } from "../../shared/domain/localized-text.js";
import { SeoText } from "../../shared/domain/seo-text.js";
import type { ProductSnapshot } from "../domain/entities/product-snapshot.js";
import type { AddressView } from "../domain/ports/product.reader.js";

/** L'adresse d'un produit à plat, telle que l'instantané la porte. */
type AddressSnapshot = Pick<ProductSnapshot, "slug" | "formerSlugs" | "seo">;

/** Ligne et adresses rangées → adresse de l'agrégat ; les anciennes par ordre alphabétique. */
export function addressOf(
  row: Pick<ProductRow, "slug" | "seoTitle" | "seoDescription">,
  slugs: readonly Pick<ProductSlugRow, "slug">[],
): AddressSnapshot {
  return {
    slug: row.slug,
    formerSlugs: slugs.map((held) => held.slug).filter((slug) => slug !== row.slug),
    seo: SeoText.of(
      readOptionalLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.seoTitle),
      readOptionalLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.seoDescription),
    ),
  };
}

/** Agrégat → colonnes de l'adresse sur la ligne du produit (les adresses portées s'écrivent à part). */
export function addressColumns(snapshot: AddressSnapshot) {
  return {
    slug: snapshot.slug,
    seoTitle: optionalLocalized(snapshot.seo.title),
    seoDescription: optionalLocalized(snapshot.seo.description),
  };
}

export function addressView(snapshot: AddressSnapshot): AddressView {
  return {
    slug: snapshot.slug,
    formerSlugs: snapshot.formerSlugs,
    seo: { title: snapshot.seo.title, description: snapshot.seo.description },
  };
}

function optionalLocalized(
  text: LocalizedText | null,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return text === null ? Prisma.DbNull : localizedColumn(FOLIE_SHOP_LANGUAGES, text);
}
