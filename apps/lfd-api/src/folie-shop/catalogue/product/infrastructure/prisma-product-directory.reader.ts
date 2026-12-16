import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import {
  ProductDirectoryReader,
  type DirectoryPage,
  type DirectoryProduct,
  type DirectorySearch,
} from "../../channels/catalogue-directory.readers.js";
import { FOLIE_SHOP_LANGUAGES, type LocalizedText } from "../../shared/domain/localized-text.js";

const DIRECTORY_SELECT = {
  id: true,
  name: true,
  category: { select: { id: true, name: true } },
  variants: {
    where: { status: "active" },
    select: { size: { select: { code: true, position: true } } },
  },
} as const;

/**
 * Deux requêtes par page. `strpos` plutôt qu'un `ILIKE` : un `%` ou un `_`
 * tapé dans la recherche reste un caractère.
 */
@Injectable()
export class PrismaProductDirectoryReader extends ProductDirectoryReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find({ search, offset, limit }: DirectorySearch): Promise<DirectoryPage<DirectoryProduct>> {
    const text = (search ?? "").trim();
    const found = await this.prisma.$queryRaw<{ id: string | null; total: number }[]>`
      WITH "found" AS (
        SELECT "id", "name" ->> 'fr' AS "label" FROM "folie_shop"."product"
        WHERE "status" IN ('draft', 'published')
          AND (strpos(lower("name" ->> 'fr'), lower(${text})) > 0
            OR strpos(lower("code"), lower(${text})) > 0)
      ), "page" AS (
        SELECT "id", "label" FROM "found" ORDER BY lower("label"), "id" LIMIT ${limit} OFFSET ${offset}
      )
      SELECT "page"."id", (SELECT COUNT(*) FROM "found")::int AS "total"
      FROM (SELECT 1) AS "one" LEFT JOIN "page" ON true
      ORDER BY lower("page"."label"), "page"."id"`;
    const ids = found.flatMap(({ id }) => (id === null ? [] : [id]));
    const rows = await this.prisma.folieShopProduct.findMany({
      where: { id: { in: ids } },
      select: DIRECTORY_SELECT,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return {
      total: found[0]?.total ?? 0,
      rows: ids.flatMap((id) => {
        const row = byId.get(id);
        return row === undefined
          ? []
          : [
              {
                id,
                name: nameOf(row.name, "folie_shop.product.name"),
                category: {
                  id: row.category.id,
                  name: nameOf(row.category.name, "folie_shop.category.name"),
                },
                sizes: sizesOf(row.variants),
              },
            ];
      }),
    };
  }
}

function nameOf(column: unknown, label: string): LocalizedText {
  return readLocalizedColumn(FOLIE_SHOP_LANGUAGES, column, label);
}

function sizesOf(
  variants: readonly {
    readonly size: { readonly code: string; readonly position: number } | null;
  }[],
): readonly string[] {
  const positions = new Map(
    variants.flatMap(({ size }) => (size === null ? [] : [[size.code, size.position] as const])),
  );
  return [...positions].sort(([, a], [, b]) => a - b).map(([code]) => code);
}
