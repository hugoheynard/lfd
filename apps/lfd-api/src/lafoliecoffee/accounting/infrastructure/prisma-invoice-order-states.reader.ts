import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { OrderCollectionStateName } from "../domain/entities/order-collection.js";
import { InvoiceOrderStatesReader } from "../domain/ports/invoice-order-states.reader.js";

/** Les états des bons de plusieurs factures, en deux lectures. */
@Injectable()
export class PrismaInvoiceOrderStatesReader extends InvoiceOrderStatesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async statesOf(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly OrderCollectionStateName[]>> {
    if (invoiceIds.length === 0) {
      return new Map();
    }
    const links = await this.prisma.invoiceOrder.findMany({
      where: { invoiceId: { in: [...invoiceIds] } },
      select: { invoiceId: true, orderId: true },
    });
    const rows = await this.prisma.orderCollection.findMany({
      where: { orderId: { in: links.map((link) => link.orderId) } },
      select: { orderId: true, state: true },
    });
    const stateOf = new Map<string, OrderCollectionStateName>(
      rows.map((row) => [row.orderId, row.state]),
    );
    const states = new Map<string, OrderCollectionStateName[]>();
    for (const { invoiceId, orderId } of links) {
      const state = stateOf.get(orderId) ?? "due";
      if (state !== "nothing_due") {
        states.set(invoiceId, [...(states.get(invoiceId) ?? []), state]);
      }
    }
    return states;
  }
}
