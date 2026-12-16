import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { OrderLineSale } from "../domain/entities/order-line-sale.js";
import { OrderLineSaleRepository } from "../domain/ports/order-line-sale.repository.js";

/**
 * La clé primaire tient qu'une ligne ne part qu'une fois : l'insertion d'une
 * seconde attend la première, puis n'écrit rien. Un `CHECK` tient qu'il n'en
 * revient pas plus qu'il n'en est parti.
 */
@Injectable()
export class PrismaOrderLineSaleRepository extends OrderLineSaleRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(orderLineRef: string): Promise<OrderLineSale | null> {
    const row = await this.prisma.folieShopStockOrderLineSale.findUnique({
      where: { orderLineRef },
      include: { items: { orderBy: { itemRef: "asc" } } },
    });
    return row === null
      ? null
      : OrderLineSale.rehydrate({
          ...{ orderLineRef, locationId: row.locationId, soldAt: row.soldAt },
          items: row.items.map(({ itemRef: sku, quantity, returned }) => ({
            ...{ sku, quantity, returned },
          })),
        });
  }

  async hold(orderLineRef: string): Promise<OrderLineSale | null> {
    await this.prisma.$queryRaw`
      SELECT "order_line_ref" FROM "folie_shop"."stock_order_line_sale"
      WHERE "order_line_ref" = ${orderLineRef} FOR UPDATE`;
    return this.load(orderLineRef);
  }

  async add(sale: OrderLineSale): Promise<boolean> {
    const { orderLineRef, locationId, soldAt, items } = sale.toPersistence();
    const written = await this.prisma.folieShopStockOrderLineSale.createMany({
      data: [{ orderLineRef, locationId, soldAt }],
      skipDuplicates: true,
    });
    if (written.count === 0) {
      return false;
    }
    await this.prisma.folieShopStockOrderLineSaleItem.createMany({
      data: items.map(({ sku, quantity, returned }) => ({
        ...{ orderLineRef, itemRef: sku, quantity, returned },
      })),
    });
    return true;
  }

  async save(sale: OrderLineSale): Promise<void> {
    const { orderLineRef, items } = sale.toPersistence();
    for (const { sku: itemRef, returned } of items) {
      await this.prisma.folieShopStockOrderLineSaleItem.update({
        where: { orderLineRef_itemRef: { orderLineRef, itemRef } },
        data: { returned },
      });
    }
  }
}
