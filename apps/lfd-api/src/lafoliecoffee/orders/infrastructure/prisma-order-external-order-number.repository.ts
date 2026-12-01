import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { OrderExternalOrderNumber } from "../domain/entities/order-external-order-number.js";
import {
  type ExternalOrderNumberWall,
  OrderExternalOrderNumberRepository,
} from "../domain/ports/order-external-order-number.repository.js";
import { ExternalOrderNumber } from "../domain/value-objects/external-order-number.js";

/**
 * La référence de commande du client sur `orders`, sous le verrou de sa ligne
 * (§ 3). Sous le mur d'un client, `company_id` est dans la requête même : une
 * commande d'une autre société ne se verrouille ni ne se relit.
 */
@Injectable()
export class PrismaOrderExternalOrderNumberRepository extends OrderExternalOrderNumberRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lock(
    orderId: string,
    wall: ExternalOrderNumberWall,
  ): Promise<OrderExternalOrderNumber | null> {
    const locked =
      wall.kind === "staff"
        ? await this.prisma.$queryRaw<{ id: string }[]>`
            SELECT "id" FROM "public"."orders" WHERE "id" = ${orderId} FOR UPDATE`
        : await this.prisma.$queryRaw<{ id: string }[]>`
            SELECT "id" FROM "public"."orders"
            WHERE "id" = ${orderId} AND "company_id" = ${wall.companyId} FOR UPDATE`;
    if (locked.length === 0) {
      return null;
    }
    const row = await this.prisma.order.findFirst({
      where: wall.kind === "staff" ? { id: orderId } : { id: orderId, companyId: wall.companyId },
      select: {
        id: true,
        orderNumber: true,
        placedByUserId: true,
        companyId: true,
        externalOrderNumber: true,
      },
    });
    if (row === null) {
      return null;
    }
    return OrderExternalOrderNumber.fromSnapshot({
      orderId: row.id,
      orderNumber: row.orderNumber,
      placedByUserId: row.placedByUserId,
      companyId: row.companyId,
      number: ExternalOrderNumber.stored(row.externalOrderNumber),
    });
  }

  async save(order: OrderExternalOrderNumber): Promise<void> {
    const next = order.pendingNumber;
    if (next === undefined) {
      return;
    }
    await this.prisma.order.update({
      where: { id: order.orderId },
      data: { externalOrderNumber: next?.value ?? null },
    });
  }
}
