import {
  Prisma,
  type FolieShopCategory as CategoryRow,
  type FolieShopCategorySlug as CategorySlugRow,
} from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import {
  localizedColumn,
  readLocalizedColumn,
  readOptionalLocalizedColumn,
} from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES, type LocalizedText } from "../../shared/domain/localized-text.js";
import { Category } from "../domain/entities/category.js";
import type { CategorySnapshot } from "../domain/entities/category-snapshot.js";
import type { CategoryView } from "../domain/ports/category.reader.js";
import type { CategoryTemplateInput } from "../domain/value-objects/category-template.js";

/** Une ligne de catégorie avec toutes ses adresses. */
export type CategoryWithSlugs = CategoryRow & { readonly slugs: readonly CategorySlugRow[] };

/** Ce que l'adaptateur demande pour relire une catégorie entière. */
export const WITH_SLUGS = { slugs: { orderBy: { slug: "asc" } } } as const;

/** Ligne → agrégat ; ses value objects revalident. */
export function toDomain(row: CategoryWithSlugs): Category {
  return Category.rehydrate(toSnapshot(row));
}

/** Ligne → vue de l'écran. Une ligne supprimée n'a rien à faire ici : l'appelant la filtre. */
export function toView(row: CategoryWithSlugs): CategoryView {
  const snapshot = toSnapshot(row);
  const { status } = snapshot;
  if (status === "deleted") {
    throw new CorruptedRecordError("folie_shop.category.status");
  }
  return {
    id: snapshot.id,
    name: snapshot.name,
    parentId: snapshot.parentId,
    slug: snapshot.slug,
    formerSlugs: snapshot.formerSlugs,
    rank: snapshot.rank,
    template: snapshot.template,
    seo: { title: snapshot.seoTitle, description: snapshot.seoDescription },
    status,
  };
}

function toSnapshot(row: CategoryWithSlugs): CategorySnapshot {
  return {
    id: row.id,
    name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.category.name"),
    parentId: row.parentId,
    slug: row.slug,
    formerSlugs: row.slugs.map((held) => held.slug).filter((slug) => slug !== row.slug),
    rank: row.rank,
    template: templateOf(row),
    seoTitle: readOptionalLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.seoTitle),
    seoDescription: readOptionalLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.seoDescription),
    status: row.status,
  };
}

function templateOf(row: CategoryRow): CategoryTemplateInput {
  const { parcelLengthMm, parcelWidthMm, parcelHeightMm, parcelWeightGrams } = row;
  const parcel = [parcelLengthMm, parcelWidthMm, parcelHeightMm, parcelWeightGrams];
  if (parcel.some((value) => value === null) && parcel.some((value) => value !== null)) {
    throw new CorruptedRecordError("folie_shop.category.parcel");
  }
  return {
    requiredAxes: row.requiredAxes,
    requiresComposition: row.requiresComposition,
    defaultParcel:
      parcelLengthMm === null ||
      parcelWidthMm === null ||
      parcelHeightMm === null ||
      parcelWeightGrams === null
        ? null
        : {
            lengthMm: parcelLengthMm,
            widthMm: parcelWidthMm,
            heightMm: parcelHeightMm,
            weightGrams: parcelWeightGrams,
          },
  };
}

/** Agrégat → colonnes de la ligne de catégorie (les adresses s'écrivent à part). */
export function categoryColumns(snapshot: CategorySnapshot) {
  const parcel = snapshot.template.defaultParcel;
  return {
    name: localizedColumn(FOLIE_SHOP_LANGUAGES, snapshot.name),
    parentId: snapshot.parentId,
    slug: snapshot.slug,
    rank: snapshot.rank,
    requiredAxes: [...snapshot.template.requiredAxes],
    requiresComposition: snapshot.template.requiresComposition,
    parcelLengthMm: parcel?.lengthMm ?? null,
    parcelWidthMm: parcel?.widthMm ?? null,
    parcelHeightMm: parcel?.heightMm ?? null,
    parcelWeightGrams: parcel?.weightGrams ?? null,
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
