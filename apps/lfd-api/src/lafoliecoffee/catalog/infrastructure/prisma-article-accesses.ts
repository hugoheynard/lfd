import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ALL_SHELVES } from "../../shared/shelf-changes/domain/shelf-change-scope.js";
import { ShelfChanges } from "../../shared/shelf-changes/domain/ports/shelf-changes.js";
import { ArticleAccess } from "../domain/entities/article-access.js";
import { ArticleAccesses } from "../domain/ports/article-accesses.js";
import { decidedAccessOf, type OrderAccessRow } from "./order-access-column.js";
import { STILL_SOLD } from "./sellable-filter.js";

const ACCESS_SELECT = {
  sku: true,
  customRecipe: true,
  override: { select: { orderAccess: true } },
  _count: { select: { reservations: true } },
} as const;

/**
 * L'accès d'un article, sur sa ligne de décision (`catalog_item_overrides`).
 *
 * 🔴 En SQL écrit, comme la visibilité réservée : `decided_at` y est
 * `@updatedAt`, et dit quand le masquage ou la mise en avant ont été décidés.
 * L'écriture ne touche que sa colonne, et les autres gestes ne la touchent pas.
 */
@Injectable()
export class PrismaArticleAccesses extends ArticleAccesses {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shelves: ShelfChanges,
  ) {
    super();
  }

  async load(sku: string): Promise<ArticleAccess | null> {
    const row = await this.prisma.catalogItem.findUnique({
      where: { sku, ...STILL_SOLD },
      select: ACCESS_SELECT,
    });
    return row === null ? null : accessOf(row);
  }

  async loadAnyOf(skus: readonly string[]): Promise<ReadonlyMap<string, ArticleAccess>> {
    if (skus.length === 0) {
      return new Map();
    }
    // withdrawn-filter: exempt — l'origine d'un article détaché est souvent
    // retirée ; on lit son accès, on ne la remet pas en vente.
    const rows = await this.prisma.catalogItem.findMany({
      where: { sku: { in: [...skus] } },
      select: ACCESS_SELECT,
    });
    return new Map(rows.map((row) => [row.sku, accessOf(row)]));
  }

  async save(access: ArticleAccess, at: Date): Promise<void> {
    const { sku, decided } = access.toPersistence();
    const written = await this.prisma.$executeRaw(Prisma.sql`
      INSERT INTO public.catalog_item_overrides ("sku", "order_access", "decided_at")
      VALUES (${sku}, ${decided}, ${at})
      ON CONFLICT ("sku") DO UPDATE SET "order_access" = EXCLUDED."order_access"
      WHERE catalog_item_overrides."order_access" IS DISTINCT FROM EXCLUDED."order_access"`);
    if (written > 0) {
      // Ouvrir ou fermer un article change le rayon de tous, public compris.
      this.shelves.changed(ALL_SHELVES);
    }
  }
}

function accessOf(row: OrderAccessRow & { readonly sku: string }): ArticleAccess {
  return ArticleAccess.reconstitute({
    sku: row.sku,
    decided: decidedAccessOf(row.override?.orderAccess),
    customRecipe: row.customRecipe,
    hasReservations: row._count.reservations > 0,
  });
}
