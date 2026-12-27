import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeparateOrder } from "../domain/services/separate-invoices.js";

/**
 * Les commandes qui donnent une facture à part, avec leur numéro — par
 * identifiant. Une lecture, aucune quand rien n'est à part : le cas courant ne
 * coûte rien. La commande peut être sur une autre facture que celle qu'elle
 * nomme (un reliquat facturé après son origine), d'où la relecture.
 */
export async function separateOrdersNamed(
  prisma: PrismaService,
  orderIds: readonly string[],
): Promise<ReadonlyMap<string, SeparateOrder>> {
  const ids = [...new Set(orderIds)];
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await prisma.order.findMany({
    where: { id: { in: ids } },
    select: { id: true, orderNumber: true },
  });
  return new Map(rows.map((row) => [row.id, { orderId: row.id, orderNumber: row.orderNumber }]));
}
