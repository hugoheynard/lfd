import { Prisma } from "../../../../platform/database/client/client.js";
import type { ListingFilters, ListingScope } from "../../channels/listing.reader.js";

/** Les filtres d'une liste, chacun une condition SQL sur la CTE `scoped`. */
export type FilterName = "size" | "colour" | "fibre" | "format" | "fit" | "price";

const FILTER_NAMES: readonly FilterName[] = ["size", "colour", "fibre", "format", "fit", "price"];

/**
 * Les déclinaisons en vitrine du périmètre, avec le code de leur taille : une
 * CTE que chaque requête de la liste reprend. Une collection ne garde que
 * ses produits (leur ordre se lit à part).
 */
export function scopedCte(scope: ListingScope): Prisma.Sql {
  const where =
    scope.kind === "category"
      ? Prisma.sql`lv."category_id" = ${scope.categoryId}`
      : Prisma.sql`lv."product_id" IN (SELECT cp."product_id" FROM "folie_shop"."collection_product" cp
                                        WHERE cp."collection_id" = ${scope.collectionId})`;
  return Prisma.sql`WITH scoped AS (
    SELECT lv."product_id", lv."price_cents", lv."colour_id", lv."format_label",
           lv."fit"::text AS "fit", lv."main_fibre",
           s."code" AS "size_code", s."position" AS "size_position"
      FROM "folie_shop"."listing_variant" lv
      LEFT JOIN "folie_shop"."size" s ON s."id" = lv."size_id"
     WHERE ${where})`;
}

/** Une valeur parmi celles choisies ; `TRUE` quand aucune ne l'est : le filtre ne filtre pas. */
function anyOf(column: string, values: readonly string[]): Prisma.Sql {
  return values.length === 0
    ? Prisma.sql`TRUE`
    : Prisma.sql`${Prisma.raw(`"${column}"`)} = ANY(${[...values]}::text[])`;
}

/** La plus haute valeur d'un `integer` Postgres : une fourchette ouverte en haut. */
const INT4_MAX = 2147483647;

/** La condition de chaque filtre. */
const CONDITIONS: Readonly<Record<FilterName, (filters: ListingFilters) => Prisma.Sql>> = {
  size: (filters) => anyOf("size_code", filters.sizeCodes),
  colour: (filters) => anyOf("colour_id", filters.colourIds),
  fibre: (filters) => anyOf("main_fibre", filters.fibres),
  format: (filters) => anyOf("format_label", filters.formats),
  fit: (filters) => anyOf("fit", filters.fits),
  price: (filters) =>
    Prisma.sql`"price_cents" BETWEEN ${filters.minPriceCents ?? 0} AND ${filters.maxPriceCents ?? INT4_MAX}`,
};

/** Tous les filtres sauf `except` : le compte d'une valeur n'applique pas son propre filtre. */
export function conditions(filters: ListingFilters, except: FilterName | null = null): Prisma.Sql {
  const parts = FILTER_NAMES.filter((name) => name !== except).map((name) =>
    CONDITIONS[name](filters),
  );
  return Prisma.join(parts, " AND ");
}

/** Une ligne de la requête des comptes : un filtre, une valeur, son compte, et ses accessoires. */
export interface FacetRow {
  readonly facet: "total" | "price" | FilterName;
  readonly value: string | null;
  readonly products: number;
  readonly rank: number | null;
  readonly name: unknown;
  readonly hex: string | null;
  readonly low: number | null;
  readonly high: number | null;
}

/**
 * **Tous les comptes d'une liste en UNE requête** : le total, puis une
 * branche par filtre — chacune sous les AUTRES filtres —, et la fourchette
 * des prix. Une valeur compte des produits, pas des déclinaisons.
 */
export function facetsQuery(scope: ListingScope, filters: ListingFilters): Prisma.Sql {
  const count = Prisma.sql`COUNT(DISTINCT "product_id")::int`;
  const none = Prisma.sql`NULL::int AS "rank", NULL::jsonb AS "name", NULL::text AS "hex",
                          NULL::int AS "low", NULL::int AS "high"`;
  const simple = (facet: FilterName, column: string) => Prisma.sql`
    SELECT ${facet}::text AS "facet", ${Prisma.raw(`"${column}"`)}::text AS "value",
           ${count} AS "products", ${none}
      FROM scoped WHERE ${Prisma.raw(`"${column}"`)} IS NOT NULL AND ${conditions(filters, facet)}
     GROUP BY 2`;
  return Prisma.sql`${scopedCte(scope)}
    SELECT 'total'::text AS "facet", NULL::text AS "value", ${count} AS "products", ${none}
      FROM scoped WHERE ${conditions(filters)}
    UNION ALL
    SELECT 'size', "size_code", ${count}, MIN("size_position")::int,
           NULL::jsonb, NULL::text, NULL::int, NULL::int
      FROM scoped WHERE "size_code" IS NOT NULL AND ${conditions(filters, "size")}
     GROUP BY "size_code"
    UNION ALL
    SELECT 'colour', sc."colour_id", COUNT(DISTINCT sc."product_id")::int,
           NULL::int, MIN(c."name"::text)::jsonb, MIN(c."hex"), NULL::int, NULL::int
      FROM scoped sc
      JOIN "folie_shop"."colour" c ON c."id" = sc."colour_id"
     WHERE ${conditions(filters, "colour")}
     GROUP BY sc."colour_id"
    UNION ALL ${simple("fibre", "main_fibre")}
    UNION ALL ${simple("format", "format_label")}
    UNION ALL ${simple("fit", "fit")}
    UNION ALL
    SELECT 'price', NULL::text, ${count}, NULL::int, NULL::jsonb, NULL::text,
           MIN("price_cents")::int, MAX("price_cents")::int
      FROM scoped WHERE ${conditions(filters, "price")}`;
}

/** L'ordre des produits d'une page, par tri. Le dernier critère départage toujours. */
const ORDER: Readonly<Record<ListingScope["sort"], Prisma.Sql>> = {
  // L'identifiant est un ULID, triable par le temps : le plus récent produit d'abord.
  newest: Prisma.sql`m."product_id" DESC`,
  price_asc: Prisma.sql`m."low" ASC, m."product_id" DESC`,
  price_desc: Prisma.sql`m."low" DESC, m."product_id" DESC`,
  chosen: Prisma.sql`cp."position" ASC, m."product_id" DESC`,
};

/**
 * **Les identifiants d'une page**, dans l'ordre du tri : les produits qui ont
 * au moins une déclinaison sous TOUS les filtres, triés par leur plus bas
 * prix, leur nouveauté ou l'ordre de la collection.
 */
export function pageQuery(
  scope: ListingScope,
  filters: ListingFilters,
  page: { readonly offset: number; readonly limit: number },
): Prisma.Sql {
  const collection =
    scope.kind === "collection"
      ? Prisma.sql`LEFT JOIN "folie_shop"."collection_product" cp
                     ON cp."collection_id" = ${scope.collectionId} AND cp."product_id" = m."product_id"`
      : Prisma.sql`CROSS JOIN (SELECT NULL::int AS "position") cp`;
  return Prisma.sql`${scopedCte(scope)},
    matched AS (
      SELECT "product_id", MIN("price_cents") AS "low"
        FROM scoped WHERE ${conditions(filters)}
       GROUP BY "product_id")
    SELECT m."product_id" AS "id"
      FROM matched m ${collection}
     ORDER BY ${ORDER[scope.sort]}
     LIMIT ${page.limit} OFFSET ${page.offset}`;
}
