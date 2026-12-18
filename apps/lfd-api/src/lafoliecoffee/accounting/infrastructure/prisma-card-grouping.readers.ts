import { Injectable } from "@nestjs/common";

import { COMMERCIAL_INVOICE } from "../../../invoicing/channels/body/index.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { CardGroupedOrdersReader } from "../domain/ports/card-grouped-orders.reader.js";
import { CardGroupingSettingsReader } from "../domain/ports/card-grouping-settings.reader.js";
import type { BillingCycle } from "../domain/services/billing-cycle.js";
import type { PayerCardGroupingEntry } from "../domain/services/card-grouping-timeline.js";
import { cardGroupedOrderWhere, ordersOfPayerWhere } from "./billable-order-criterion.js";
import { payerCardGroupingEntryOf } from "./card-invoicing.mapper.js";

/** Les réglages de facture carte de tous les payeurs d'une entité, groupés par payeur. */
@Injectable()
export class PrismaCardGroupingSettingsReader extends CardGroupingSettingsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async settingsOf(
    legalEntityId: string,
  ): Promise<ReadonlyMap<string, readonly PayerCardGroupingEntry[]>> {
    const rows = await this.prisma.payerCardInvoicing.findMany({
      where: { legalEntityId },
      orderBy: [{ payerCompanyId: "asc" }, { effectiveFrom: "asc" }],
    });
    const byPayer = new Map<string, PayerCardGroupingEntry[]>();
    for (const row of rows) {
      const entries = byPayer.get(row.payerCompanyId) ?? [];
      entries.push(payerCardGroupingEntryOf(row));
      byPayer.set(row.payerCompanyId, entries);
    }
    return byPayer;
  }
}

/**
 * L'assiette de la facture regroupée d'un payeur (`cardGroupedOrderWhere`),
 * puis celles qui n'ont pas de facture 380 — deux requêtes : `invoice_order`
 * ne déclare pas de relation vers `orders`.
 *
 * Pas de mur tenant : l'appelant est l'émission staff ou l'automatisme ; la
 * clé est le payeur.
 */
@Injectable()
export class PrismaCardGroupedOrdersReader extends CardGroupedOrdersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async uninvoicedOf(payerCompanyId: string, period: BillingCycle): Promise<readonly string[]> {
    const orders = await this.prisma.order.findMany({
      where: {
        ...cardGroupedOrderWhere(period.startsAt, period.closesAt),
        ...ordersOfPayerWhere(payerCompanyId),
      },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    if (orders.length === 0) {
      return [];
    }
    const invoiced = await this.prisma.invoiceOrder.findMany({
      where: { orderId: { in: orders.map((order) => order.id) }, invoiceType: COMMERCIAL_INVOICE },
      select: { orderId: true },
    });
    const covered = new Set(invoiced.map((row) => row.orderId));
    return orders.map((order) => order.id).filter((id) => !covered.has(id));
  }
}
