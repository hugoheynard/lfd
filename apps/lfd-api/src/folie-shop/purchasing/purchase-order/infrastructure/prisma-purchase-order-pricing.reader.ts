import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CurrencyCode } from "../../shared/domain/currency-code.js";
import {
  PurchaseOrderPricingReader,
  type PurchaseOrderPricingView,
} from "../domain/ports/purchase-order-pricing.reader.js";
import { priceOrder } from "../domain/services/purchase-order-pricing.js";
import { ORDER_LINES_INCLUDE, toSnapshot } from "./purchase-order.mapper.js";

/** Adaptateur Prisma de la lecture des prix : la commande et ses lignes, chiffrées par le domaine. */
@Injectable()
export class PrismaPurchaseOrderPricingReader extends PurchaseOrderPricingReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async pricingOf(id: string): Promise<PurchaseOrderPricingView | null> {
    const row = await this.prisma.folieShopPurchaseOrder.findUnique({
      where: { id },
      include: ORDER_LINES_INCLUDE,
    });
    if (row === null) {
      return null;
    }
    const order = toSnapshot(row);
    const currency = CurrencyCode.of(order.currencyCode);
    return {
      orderId: order.id,
      reference: order.reference,
      currencyCode: currency.code,
      exponent: currency.exponent,
      ...priceOrder(order.lines),
    };
  }
}
