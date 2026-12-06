import { Injectable } from "@nestjs/common";

import { OrderStatus } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  CompanyDirectOrders,
  type CompanyDirectOrder,
  type CompanyDirectOrdersPeriod,
  type DirectOrderStatus,
} from "../../../recurring/channels/commerce/index.js";
import { snapshotOf } from "./delivery-run-sheet.query.js";
import { fulfillmentOf } from "./order-fulfillment.parse.js";
import { siteIdOf } from "./pickup-site.parse.js";

/** Ce qui n'est pas une commande servie au planificateur : un brouillon, une annulée. */
const NOT_SERVED: readonly OrderStatus[] = [OrderStatus.draft, OrderStatus.cancelled];

const SELECT = {
  id: true,
  orderNumber: true,
  requestedDeliveryDate: true,
  status: true,
  fulfillmentMethod: true,
  deliveryAddressSnapshot: true,
  pickupAddress: true,
  fulfillment: true,
  lines: { select: { sku: true, quantity: true }, orderBy: { id: "asc" } },
} as const;

/**
 * Les commandes directes d'une société sur une période, pour le planificateur
 * (`CompanyDirectOrders`). UNE requête (lignes jointes, `relationJoins`),
 * murée par `company_id`, bornée aux jours servis de la période ; ni les
 * commandes issues d'une colonne (`from_planned_column_id`), ni les
 * brouillons, ni les annulées.
 */
@Injectable()
export class PrismaCompanyDirectOrders extends CompanyDirectOrders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofPeriod(period: CompanyDirectOrdersPeriod): Promise<readonly CompanyDirectOrder[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        companyId: period.companyId,
        fromPlannedColumnId: null,
        status: { notIn: [...NOT_SERVED] },
        requestedDeliveryDate: {
          gte: new Date(`${period.from}T00:00:00.000Z`),
          lte: new Date(`${period.to}T00:00:00.000Z`),
        },
      },
      select: SELECT,
      orderBy: [{ requestedDeliveryDate: "asc" }, { orderNumber: "asc" }],
    });
    return rows.flatMap((row) => {
      const status = servedStatusOf(row.status);
      if (row.requestedDeliveryDate === null || status === null) {
        return [];
      }
      const window = fulfillmentOf(row.fulfillment).window.value;
      const delivery = row.fulfillmentMethod === "delivery";
      return [
        {
          id: row.id,
          orderNumber: row.orderNumber,
          serviceDay: row.requestedDeliveryDate.toISOString().slice(0, 10),
          method: row.fulfillmentMethod,
          deliveryAddress: delivery ? snapshotOf(row.deliveryAddressSnapshot) : null,
          pickupAddressId: delivery ? null : siteIdOf(row.pickupAddress),
          window: window === null ? null : { start: window.start, end: window.end },
          lines: row.lines.map((line) => ({ sku: line.sku, quantity: line.quantity })),
          status,
        },
      ];
    });
  }
}

/** Le statut d'une commande servie ; `null` pour ce que le `where` écarte déjà. */
function servedStatusOf(status: OrderStatus): DirectOrderStatus | null {
  return status === OrderStatus.draft || status === OrderStatus.cancelled ? null : status;
}
