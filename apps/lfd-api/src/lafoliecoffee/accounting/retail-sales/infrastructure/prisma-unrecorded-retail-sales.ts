import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  UnrecordedRetailSales,
  type UnrecordedRetailSale,
} from "../domain/ports/unrecorded-retail-sales.js";
import { dayColumn } from "./retail-sale.mapper.js";

/** La file, une ligne par commande ; sous le verrou de la commande. */
@Injectable()
export class PrismaUnrecordedRetailSales extends UnrecordedRetailSales {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async report(sale: UnrecordedRetailSale, at: Date): Promise<boolean> {
    const { orderId, reason, message } = sale;
    const open = await this.prisma.unrecordedRetailSale.findUnique({ where: { orderId } });
    // Le même refus garde la date de son premier signalement.
    if (open?.closedAt === null && open.reason === reason && open.message === message) {
      return false;
    }
    const data = {
      orderNumber: sale.orderNumber,
      legalEntityId: sale.legalEntityId,
      placedOn: dayColumn(sale.placedOn),
      reason,
      message,
      reportedAt: at,
      closedAt: null,
    };
    await this.prisma.unrecordedRetailSale.upsert({
      where: { orderId },
      create: { orderId, ...data },
      update: data,
    });
    return true;
  }

  async close(orderId: string, at: Date): Promise<void> {
    await this.prisma.unrecordedRetailSale.updateMany({
      where: { orderId, closedAt: null },
      data: { closedAt: at },
    });
  }
}
