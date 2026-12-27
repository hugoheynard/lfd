import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { SeparateInvoiceOrdersReader } from "../domain/ports/separate-invoice-orders.reader.js";
import { NO_SEPARATE_ORDER_COLUMN } from "./prisma-monthly-invoice-outcomes.js";
import { separateOrdersNamed } from "./separate-orders-named.js";

/**
 * `invoice_monthly_outcome.separate_order_id` des pièces du lot : une lecture,
 * et celle des numéros seulement s'il y a une facture à part.
 */
@Injectable()
export class PrismaSeparateInvoiceOrdersReader extends SeparateInvoiceOrdersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async orderNumbersOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (invoiceIds.length === 0) {
      return new Map();
    }
    const outcomes = await this.prisma.invoiceMonthlyOutcome.findMany({
      where: {
        invoiceId: { in: [...invoiceIds] },
        separateOrderId: { not: NO_SEPARATE_ORDER_COLUMN },
      },
      select: { invoiceId: true, separateOrderId: true },
    });
    const named = await separateOrdersNamed(
      this.prisma,
      outcomes.map((row) => row.separateOrderId),
    );
    return new Map(
      outcomes.flatMap(({ invoiceId, separateOrderId }) => {
        const order = named.get(separateOrderId);
        return invoiceId === null || order === undefined
          ? []
          : [[invoiceId, order.orderNumber] as const];
      }),
    );
  }
}
