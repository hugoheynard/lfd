import {
  Prisma,
  type FolieShopCollection as CollectionRow,
  type FolieShopCollectionProduct as MemberRow,
  type FolieShopCollectionSlug as CollectionSlugRow,
} from "../../../../platform/database/client/client.js";
import {
  localizedColumn,
  readLocalizedColumn,
  readOptionalLocalizedColumn,
} from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES, type LocalizedText } from "../../shared/domain/localized-text.js";
import { Collection } from "../domain/entities/collection.js";
import type { CollectionSnapshot } from "../domain/entities/collection-snapshot.js";

/** Un produit supprimé a cessé de compter : ni l'agrégat ni l'écran ne le voient. */
export const LIVE_MEMBER = { product: { status: { not: "deleted" } } } as const;

/** Une ligne de collection avec ses adresses et ses produits vivants, dans l'ordre. */
export type CollectionWithParts = CollectionRow & {
  readonly slugs: readonly CollectionSlugRow[];
  readonly products: readonly MemberRow[];
};

/** Ce que l'adaptateur demande pour relire une collection entière. */
export const WITH_PARTS = {
  slugs: { orderBy: { slug: "asc" } },
  products: { where: LIVE_MEMBER, orderBy: { position: "asc" } },
} as const;

/** Ligne → agrégat ; ses value objects revalident. */
export function toDomain(row: CollectionWithParts): Collection {
  return Collection.rehydrate(toSnapshot(row));
}

export function toSnapshot(row: CollectionWithParts): CollectionSnapshot {
  return {
    id: row.id,
    name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.collection.name"),
    slug: row.slug,
    formerSlugs: row.slugs.map((held) => held.slug).filter((slug) => slug !== row.slug),
    productIds: row.products.map((member) => member.productId),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    coverUrl: row.coverUrl,
    seoTitle: readOptionalLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.seoTitle),
    seoDescription: readOptionalLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.seoDescription),
    status: row.status,
  };
}

/** Agrégat → colonnes de la ligne de collection (adresses et produits s'écrivent à part). */
export function collectionColumns(snapshot: CollectionSnapshot) {
  return {
    name: localizedColumn(FOLIE_SHOP_LANGUAGES, snapshot.name),
    slug: snapshot.slug,
    startsAt: snapshot.startsAt,
    endsAt: snapshot.endsAt,
    coverUrl: snapshot.coverUrl,
    seoTitle: optionalLocalized(snapshot.seoTitle),
    seoDescription: optionalLocalized(snapshot.seoDescription),
    status: snapshot.status,
  };
}

function optionalLocalized(
  text: LocalizedText | null,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return text === null ? Prisma.DbNull : localizedColumn(FOLIE_SHOP_LANGUAGES, text);
}
