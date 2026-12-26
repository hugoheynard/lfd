import type { Prisma } from "../../../platform/database/client/client.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { preparedLinesOf } from "../domain/services/prepared-lines.js";
import { PREPARED_GIFT_SELECT, preparedGiftOf } from "./order-gift.columns.js";

/** Une ligne préparée, telle que la base la garde : aucun montant. */
export interface PreparedLineRow {
  readonly sku: string;
  readonly productNameSnapshot: string;
  readonly quantity: number;
  readonly saleUnit: string;
}

/**
 * **Le préparé de plusieurs commandes** (`preparedLinesOf`), pour les lectures qui
 * partent des lignes et non de la commande : les lignes dans leur ordre d'écriture,
 * et le cadeau rangé à part. Deux requêtes, quel que soit le nombre de commandes.
 *
 * Une commande sans ligne ni cadeau n'a pas d'entrée.
 */
export async function preparedLinesByOrder(
  prisma: Pick<PrismaService, "orderLine" | "orderGift">,
  orderIds: readonly string[],
  order?: Prisma.OrderWhereInput,
): Promise<ReadonlyMap<string, readonly PreparedLineRow[]>> {
  if (orderIds.length === 0) {
    return new Map();
  }
  const where = {
    orderId: { in: [...orderIds] },
    ...(order === undefined ? {} : { order }),
  };
  const [lines, gifts] = await Promise.all([
    prisma.orderLine.findMany({
      where,
      orderBy: [{ orderId: "asc" }, { id: "asc" }],
      select: {
        orderId: true,
        sku: true,
        productNameSnapshot: true,
        quantity: true,
        saleUnit: true,
      },
    }),
    prisma.orderGift.findMany({
      where,
      select: { orderId: true, ...PREPARED_GIFT_SELECT.select },
    }),
  ]);
  const paid = new Map<string, PreparedLineRow[]>();
  for (const { orderId, ...line } of lines) {
    const known = paid.get(orderId);
    if (known === undefined) {
      paid.set(orderId, [line]);
    } else {
      known.push(line);
    }
  }
  const giftOf = new Map(gifts.map((gift) => [gift.orderId, gift]));
  return new Map(
    [...new Set([...paid.keys(), ...giftOf.keys()])].map((orderId) => [
      orderId,
      preparedLinesOf<PreparedLineRow>(
        paid.get(orderId) ?? [],
        preparedGiftOf(giftOf.get(orderId) ?? null),
      ),
    ]),
  );
}
