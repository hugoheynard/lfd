import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { RetailSale } from "../domain/entities/retail-sale.js";
import { RetailSaleRepository } from "../domain/ports/retail-sale.repository.js";
import {
  movementColumns,
  RETAIL_SALE_INCLUDE,
  retailSaleColumns,
  retailSaleOf,
} from "./retail-sale.mapper.js";

/**
 * Les ventes, en ajout seul : la base refuse toute réécriture, une seconde
 * vente de la même commande (`order_id`) et un second mouvement de la même
 * sorte pour un remboursement (`refund_id, kind`).
 */
@Injectable()
export class PrismaRetailSaleRepository extends RetailSaleRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(orderId: string): Promise<RetailSale | null> {
    const row = await this.prisma.retailSale.findUnique({
      where: { orderId },
      include: RETAIL_SALE_INCLUDE,
    });
    return row === null ? null : retailSaleOf(row);
  }

  async save(sale: RetailSale): Promise<void> {
    if (sale.isNew) {
      await this.prisma.retailSale.create({ data: retailSaleColumns(sale) });
    }
    if (sale.newMovements.length > 0) {
      await this.prisma.retailSaleMovement.createMany({
        data: sale.newMovements.map((movement) => movementColumns(sale.toState().id, movement)),
      });
    }
  }
}
