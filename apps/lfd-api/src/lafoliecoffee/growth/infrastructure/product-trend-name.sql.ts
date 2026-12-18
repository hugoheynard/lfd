import { Prisma } from "../../../platform/database/client/client.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";

/**
 * Le nom d'un produit, ou `null` s'il est inconnu : la ligne de commande la
 * plus récente (tout statut — elle dit que le SKU a existé), sinon l'article
 * du catalogue servi. Une requête, partagée par l'évolution et les clients.
 */
export async function productNameOf(prisma: PrismaService, sku: string): Promise<string | null> {
  const [row] = await prisma.$queryRaw<{ readonly name: string | null }[]>(Prisma.sql`
    SELECT COALESCE(
      (SELECT "l"."product_name_snapshot"
        FROM "order_lines" "l"
        JOIN "orders" "o" ON "o"."id" = "l"."order_id"
        WHERE "l"."sku" = ${sku}
        ORDER BY "o"."created_at" DESC, "l"."id" DESC
        LIMIT 1),
      (SELECT "ci"."name" FROM "catalog_items" "ci" WHERE "ci"."sku" = ${sku})
    ) AS "name"`);
  return row?.name ?? null;
}
