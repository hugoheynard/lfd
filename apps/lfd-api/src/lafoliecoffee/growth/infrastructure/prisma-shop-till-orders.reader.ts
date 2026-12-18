import { pickupSnapshotSchema } from "@lfd/contracts";
import type { OutsideSettlementMode } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { REVENUE_ORDER_STATUSES } from "../domain/revenue-scope.js";
import { ShopTillOrdersReader } from "../domain/ports/shop-till-orders.reader.js";
import type { ShopTillOrderEntry } from "../domain/shop-till/shop-till-orders-report.js";

/** Le statut d'une commande remise au client. */
const HANDED_OVER = "fulfilled";
/**
 * Le statut d'une commande que le client n'est pas venu retirer. Hors du
 * périmètre du CA (`REVENUE_ORDER_STATUSES`) — rien n'a été vendu —, mais
 * commandée : ce rapport la compte, à part.
 */
const NOT_COLLECTED = "no_show";

/**
 * Le mode du rapport pour un lieu lu en base. Exhaustif : un lieu ajouté à
 * l'enum ne compile plus tant qu'il n'est pas rangé ici.
 */
function modeOf(
  venue: "shop_till" | "shop_till_prepaid" | "third_party_app",
): OutsideSettlementMode {
  switch (venue) {
    case "shop_till":
      return "shop_till";
    case "shop_till_prepaid":
      return "shop_till_prepaid";
    case "third_party_app":
      return "third_party_app";
    default: {
      const unknown: never = venue;
      return unknown;
    }
  }
}

/**
 * Les commandes réglées hors système d'une période de retrait — une requête,
 * bornée par le jour demandé (`@db.Date`). Statuts : ceux d'une commande
 * passée (`REVENUE_ORDER_STATUSES`) et la non retirée, un lieu hors système
 * posé en plus (`settlement_venue IS NOT NULL` : toute valeur l'est).
 */
@Injectable()
export class PrismaShopTillOrdersReader extends ShopTillOrdersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async entries(from: string, to: string): Promise<readonly ShopTillOrderEntry[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        settlementVenue: { not: null },
        status: { in: [...REVENUE_ORDER_STATUSES, NOT_COLLECTED] },
        requestedDeliveryDate: {
          gte: new Date(`${from}T00:00:00.000Z`),
          lte: new Date(`${to}T00:00:00.000Z`),
        },
      },
      select: {
        status: true,
        totalCents: true,
        requestedDeliveryDate: true,
        pickupAddress: true,
        settlementVenue: true,
        thirdPartyAppName: true,
      },
    });
    return rows.flatMap((row) => {
      if (row.requestedDeliveryDate === null || row.settlementVenue === null) {
        return [];
      }
      const pickup = pickupSnapshotSchema.safeParse(row.pickupAddress);
      return [
        {
          mode: modeOf(row.settlementVenue),
          appName: row.thirdPartyAppName,
          day: row.requestedDeliveryDate.toISOString().slice(0, 10),
          siteId: pickup.success ? (pickup.data.siteId ?? null) : null,
          pickupLabel: pickup.success && pickup.data.label !== "" ? pickup.data.label : null,
          totalCents: row.totalCents,
          handedOver: row.status === HANDED_OVER,
          notCollected: row.status === NOT_COLLECTED,
        },
      ];
    });
  }
}
