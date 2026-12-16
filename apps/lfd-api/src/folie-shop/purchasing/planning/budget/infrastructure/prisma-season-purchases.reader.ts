import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { CARRYING, NOT_RECEIVED } from "../../../shipment/domain/entities/shipment.js";
import {
  SeasonPurchasesReader,
  type SeasonPurchase,
} from "../domain/ports/season-purchases.reader.js";

/** Les articles des commandes passées ou soldées de la saison, en une requête. */
@Injectable()
export class PrismaSeasonPurchasesReader extends SeasonPurchasesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(seasonId: string, exceptOrderId: string | null): Promise<readonly SeasonPurchase[]> {
    const rows = await this.prisma.folieShopPurchaseOrderItem.findMany({
      where: {
        line: {
          order: {
            seasonId,
            status: { in: ["placed", "closed"] },
            ...(exceptOrderId === null ? {} : { id: { not: exceptOrderId } }),
          },
        },
      },
      select: {
        id: true,
        itemRef: true,
        pieces: true,
        line: {
          select: { unitPriceMinor: true, order: { select: { currencyCode: true, status: true } } },
        },
        shipmentLines: {
          where: { shipment: { status: { in: [...CARRYING] } } },
          select: { pieces: true, shipment: { select: { status: true } } },
        },
        receiptLines: { where: { attached: true }, select: { pieces: true } },
      },
    });
    return rows.flatMap(({ id, itemRef, pieces, line, shipmentLines, receiptLines }) => {
      const carried = sum([...shipmentLines, ...receiptLines]);
      const travelling = sum(
        shipmentLines.filter(({ shipment }) => NOT_RECEIVED.includes(shipment.status)),
      );
      // Soldée, la commande ne remplit plus de conteneur ; ce qui voyage arrive encore.
      const toShip = line.order.status === "placed" ? Math.max(0, pieces - carried) : 0;
      return line.unitPriceMinor === null
        ? []
        : [
            {
              orderItemId: id,
              sku: itemRef,
              currencyCode: line.order.currencyCode,
              unitPriceMinor: line.unitPriceMinor,
              awaitedPieces: toShip + travelling,
            },
          ];
    });
  }
}

function sum(lines: readonly { readonly pieces: number }[]): number {
  return lines.reduce((total, { pieces }) => total + pieces, 0);
}
