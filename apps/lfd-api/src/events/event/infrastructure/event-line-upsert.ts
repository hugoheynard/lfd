import { Prisma } from "../../../platform/database/client/client.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { EventLineState } from "../domain/entities/event-line.js";

/**
 * Écrit des lignes **en un aller-retour**, quel que soit leur nombre : une
 * insertion en tête change le rang de toutes les suivantes, et un `upsert` par
 * ligne ferait durer la transaction, donc le verrou de l'événement, avec la liste.
 */
export async function upsertEventLines(
  db: Pick<PrismaService, "$executeRaw">,
  orderId: string,
  lines: readonly EventLineState[],
): Promise<void> {
  if (lines.length === 0) {
    return;
  }
  await db.$executeRaw`
    INSERT INTO "events"."event_line"
      ("id", "order_id", "position", "section", "label", "sku", "sale_unit", "quantity",
       "unit", "note", "incomplete", "supplier_id", "updated_by", "updated_at", "archived_at")
    VALUES ${Prisma.join(lines.map((line) => rowOf(orderId, line)))}
    ON CONFLICT ("id") DO UPDATE SET
      "position" = EXCLUDED."position",
      "section" = EXCLUDED."section",
      "label" = EXCLUDED."label",
      "sku" = EXCLUDED."sku",
      "sale_unit" = EXCLUDED."sale_unit",
      "quantity" = EXCLUDED."quantity",
      "unit" = EXCLUDED."unit",
      "note" = EXCLUDED."note",
      "incomplete" = EXCLUDED."incomplete",
      "supplier_id" = EXCLUDED."supplier_id",
      "updated_by" = EXCLUDED."updated_by",
      "updated_at" = EXCLUDED."updated_at",
      "archived_at" = EXCLUDED."archived_at"`;
}

function rowOf(orderId: string, line: EventLineState): Prisma.Sql {
  const { item } = line;
  const sku = item.kind === "article" ? item.sku : null;
  const saleUnit = item.kind === "article" ? item.saleUnit : null;
  const unit = item.kind === "free" ? item.unit : null;
  return Prisma.sql`(${line.id}, ${orderId}, ${line.position}, ${line.section}, ${line.label},
    ${sku}, ${saleUnit}, ${line.quantity}, ${unit}, ${line.note}, ${line.incomplete},
    ${line.supplierId}, ${line.updatedBy}, ${line.updatedAt}, ${line.archivedAt})`;
}
