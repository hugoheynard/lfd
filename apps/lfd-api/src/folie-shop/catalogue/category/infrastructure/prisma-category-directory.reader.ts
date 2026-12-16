import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import {
  CategoryDirectoryReader,
  type DirectoryCategory,
  type DirectoryPage,
  type DirectorySearch,
} from "../../channels/catalogue-directory.readers.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";

interface CategoryRow {
  readonly id: string | null;
  readonly name: unknown;
  readonly total: number;
}

/** Une requête : la page et le total, qui se lit même quand la page est vide. */
@Injectable()
export class PrismaCategoryDirectoryReader extends CategoryDirectoryReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find({
    search,
    offset,
    limit,
  }: DirectorySearch): Promise<DirectoryPage<DirectoryCategory>> {
    const text = (search ?? "").trim();
    const found = await this.prisma.$queryRaw<CategoryRow[]>`
      WITH "found" AS (
        SELECT "id", "name" FROM "folie_shop"."category"
        WHERE "status" = 'active' AND strpos(lower("name" ->> 'fr'), lower(${text})) > 0
      ), "page" AS (
        SELECT "id", "name" FROM "found"
        ORDER BY lower("name" ->> 'fr'), "id" LIMIT ${limit} OFFSET ${offset}
      )
      SELECT "page"."id", "page"."name", (SELECT COUNT(*) FROM "found")::int AS "total"
      FROM (SELECT 1) AS "one" LEFT JOIN "page" ON true
      ORDER BY lower("page"."name" ->> 'fr'), "page"."id"`;
    return {
      total: found[0]?.total ?? 0,
      rows: found.flatMap(({ id, name }) =>
        id === null
          ? []
          : [
              {
                id,
                name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, name, "folie_shop.category.name"),
              },
            ],
      ),
    };
  }
}
