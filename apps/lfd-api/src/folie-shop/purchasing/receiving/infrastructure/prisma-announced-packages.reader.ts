import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  AnnouncedPackagesReader,
  type AnnouncedPackage,
} from "../../../stock/channels/purchasing/index.js";

/**
 * Deux requêtes, quel que soit le lot : les cartons des listes en vigueur du
 * conteneur, et les cartons fournisseur de ceux qui l'ont chargé. Un carton
 * fournisseur archivé compte encore : il arrive après sa commande.
 */
@Injectable()
export class PrismaAnnouncedPackagesReader extends AnnouncedPackagesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async packagesByCode(
    shipmentId: string,
    codes: readonly string[],
  ): Promise<ReadonlyMap<string, readonly AnnouncedPackage[]>> {
    const found = new Map<string, AnnouncedPackage[]>();
    if (codes.length === 0) {
      return found;
    }
    const [cartons, packs] = await Promise.all([
      this.cartons(shipmentId, codes),
      this.packs(shipmentId, codes),
    ]);
    for (const { code, announced } of [...cartons, ...packs]) {
      found.set(code, [...(found.get(code) ?? []), announced]);
    }
    return found;
  }

  private async cartons(shipmentId: string, codes: readonly string[]): Promise<readonly Coded[]> {
    const rows = await this.prisma.folieShopPackingCarton.findMany({
      where: { number: { in: [...codes] }, packingList: { shipmentId, replacedAt: null } },
      include: { lines: { include: { orderItem: { select: { itemRef: true } } } } },
    });
    return rows.map((row) => ({
      code: row.number,
      announced: {
        kind: "carton",
        id: row.id,
        contents: row.lines.map(({ orderItemId, pieces, orderItem }) => ({
          sku: orderItem.itemRef,
          pieces,
          orderItemId,
        })),
      },
    }));
  }

  private async packs(shipmentId: string, codes: readonly string[]): Promise<readonly Coded[]> {
    const rows = await this.prisma.folieShopSupplierPack.findMany({
      where: {
        barcode: { in: [...codes] },
        supplier: {
          orders: {
            some: {
              lines: { some: { items: { some: { shipmentLines: { some: { shipmentId } } } } } },
            },
          },
        },
      },
      include: { lines: true },
    });
    return rows.flatMap((row) =>
      row.barcode === null
        ? []
        : [
            {
              code: row.barcode,
              announced: {
                kind: "pack",
                id: row.id,
                contents: row.lines.map(({ itemRef, pieces }) => ({
                  sku: itemRef,
                  pieces,
                  orderItemId: null,
                })),
              },
            },
          ],
    );
  }
}

interface Coded {
  readonly code: string;
  readonly announced: AnnouncedPackage;
}
