import { pickupSnapshotSchema } from "@lfd/contracts";
import { OUTSIDE_SETTLEMENT_MODES, type OutsideSettlementMode } from "@lfd/backoffice-contracts";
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

/** Un lieu de règlement, tel que la colonne le porte. */
type VenueColumn = OutsideSettlementMode | "billed_outside";

/**
 * Le mode du rapport pour un lieu lu en base, `null` pour un lieu hors du
 * rapport : `billed_outside` ne passe par aucune caisse ni application, et ses
 * montants ne sont réclamés par personne. Exhaustif : un lieu ajouté à l'enum
 * ne compile plus tant qu'il n'est pas rangé ici.
 */
function modeOf(venue: VenueColumn): OutsideSettlementMode | null {
  switch (venue) {
    case "shop_till":
      return "shop_till";
    case "shop_till_prepaid":
      return "shop_till_prepaid";
    case "third_party_app":
      return "third_party_app";
    case "billed_outside":
      return null;
    default: {
      const unknown: never = venue;
      return unknown;
    }
  }
}

/**
 * Les commandes réglées hors système d'une période de retrait — une requête,
 * bornée par le jour demandé (`@db.Date`). Statuts : ceux d'une commande
 * passée (`REVENUE_ORDER_STATUSES`) et la non retirée, et l'un des lieux que
 * le rapport ventile (`OUTSIDE_SETTLEMENT_MODES`).
 */
@Injectable()
export class PrismaShopTillOrdersReader extends ShopTillOrdersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async entries(from: string, to: string): Promise<readonly ShopTillOrderEntry[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        settlementVenue: { in: [...OUTSIDE_SETTLEMENT_MODES] },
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
      const mode = row.settlementVenue === null ? null : modeOf(row.settlementVenue);
      if (row.requestedDeliveryDate === null || mode === null) {
        return [];
      }
      const pickup = pickupSnapshotSchema.safeParse(row.pickupAddress);
      return [
        {
          mode,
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
