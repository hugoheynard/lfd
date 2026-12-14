import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import type { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import type { ProductCard } from "../../channels/listing.reader.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";

interface CardRow {
  readonly id: string;
  readonly slug: string | null;
  readonly name: unknown;
  readonly low: number;
  readonly high: number;
  readonly colours: readonly string[];
  readonly image: string | null;
}

/**
 * **Les vignettes de ces produits, en UNE requête**, dans l'ordre des
 * identifiants demandés. Seuls les produits présents dans la vitrine en
 * sortent : leurs prix « à partir de » et leurs couleurs se lisent sur la
 * projection, leur image est la première de la galerie de la couleur par
 * défaut, sinon la première de la galerie générale (§ 5.8).
 */
export async function readProductCards(
  prisma: PrismaService,
  productIds: readonly string[],
): Promise<readonly ProductCard[]> {
  if (productIds.length === 0) {
    return [];
  }
  const rows = await prisma.$queryRaw<CardRow[]>`
    SELECT p."id", p."slug", p."name",
           MIN(lv."price_cents")::int AS "low", MAX(lv."price_cents")::int AS "high",
           COALESCE(ARRAY_AGG(DISTINCT lv."colour_id") FILTER (WHERE lv."colour_id" IS NOT NULL),
                    '{}') AS "colours",
           (SELECT pm."url"
              FROM "folie_shop"."product_media" pm
              LEFT JOIN "folie_shop"."variant" dv ON dv."id" = p."default_variant_id"
             WHERE pm."product_id" = p."id"
               AND (pm."colour_id" IS NULL OR pm."colour_id" = dv."colour_id")
             ORDER BY (pm."colour_id" IS NULL), pm."position"
             LIMIT 1) AS "image"
      FROM "folie_shop"."product" p
      JOIN "folie_shop"."listing_variant" lv ON lv."product_id" = p."id"
     WHERE p."id" = ANY(${[...productIds]}::text[])
     GROUP BY p."id"`;
  const byId = new Map(rows.map((row) => [row.id, row]));
  return productIds.flatMap((id) => {
    const row = byId.get(id);
    return row === undefined ? [] : [cardOf(row)];
  });
}

function cardOf(row: CardRow): ProductCard {
  // Un produit en vitrine est en ligne, et un produit en ligne a une adresse
  // (`product_published_has_slug`).
  if (row.slug === null) {
    throw new CorruptedRecordError("folie_shop.product.slug");
  }
  return {
    productId: row.id,
    slug: row.slug,
    name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.product.name"),
    fromPriceCents: row.low,
    toPriceCents: row.high,
    imageUrl: row.image,
    colourIds: [...row.colours].sort(),
  };
}
