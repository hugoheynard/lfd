import { Injectable } from "@nestjs/common";

import { violatedConstraint } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { ShopSales } from "../domain/entities/shop-sales.js";
import { ShopSalesAlreadyRecordedError } from "../domain/errors/shop-sales-errors.js";
import { ShopSalesRepository } from "../domain/ports/shop-sales.repository.js";

/** L'unicité partielle `(boutique, jour)` des lots qui ne sont pas des compléments. */
const DAY_CONSTRAINT = "stock_shop_sales_single_day";

@Injectable()
export class PrismaShopSalesRepository extends ShopSalesRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(sales: ShopSales, shopName: string): Promise<void> {
    const { lines, soldOn, releasedHolders, ...columns } = sales.toPersistence();
    try {
      await this.prisma.folieShopStockShopSales.create({
        data: {
          ...columns,
          soldOn: new Date(`${soldOn}T00:00:00.000Z`),
          releasedHolders: [...releasedHolders],
        },
      });
    } catch (error: unknown) {
      if (violatedConstraint(error)?.includes(DAY_CONSTRAINT) === true) {
        throw new ShopSalesAlreadyRecordedError(shopName, soldOn);
      }
      throw error;
    }
    await this.prisma.folieShopStockShopSalesLine.createMany({
      data: lines.map(({ sku, quantity, posted, missing }) => ({
        ...{ quantity, posted, missing },
        ...{ shopSalesId: columns.id, itemRef: sku },
      })),
    });
    await this.prisma.folieShopStockShopSalesComponent.createMany({
      data: lines.flatMap(({ sku: kitRef, components }) =>
        components.map(({ sku, ...pieces }) => ({
          ...pieces,
          ...{ shopSalesId: columns.id, kitRef, itemRef: sku },
        })),
      ),
    });
  }
}
