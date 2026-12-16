import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { LocationOccupancy } from "../domain/ports/location-occupancy.js";

/** Adaptateur Prisma : le stock posé, lu sur les soldes que le registre tient. */
@Injectable()
export class PrismaLocationOccupancy extends LocationOccupancy {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async holdsStock(locationId: string): Promise<boolean> {
    const held = await this.prisma.folieShopStockAllocation.count({
      where: { locationId, OR: [{ onHand: { gt: 0 } }, { reserved: { gt: 0 } }] },
    });
    return held > 0;
  }

  async binHoldsStock(binId: string): Promise<boolean> {
    const held = await this.prisma.folieShopStockLevel.count({
      where: { binId, onHand: { gt: 0 } },
    });
    return held > 0;
  }

  async activeHostedNames(locationId: string): Promise<readonly string[]> {
    const rows = await this.prisma.folieShopStockLocation.findMany({
      where: { hostedInId: locationId, status: "active" },
      select: { name: true },
      orderBy: { name: "asc" },
    });
    return rows.map((row) => row.name);
  }

  async incomingTransfers(locationId: string): Promise<readonly string[]> {
    const rows = await this.prisma.folieShopStockTransfer.findMany({
      where: { destinationId: locationId, status: { in: ["prepared", "shipped"] } },
      select: { reference: true },
      orderBy: { reference: "asc" },
    });
    return rows.map((row) => row.reference);
  }

  async preorderedSkus(locationId: string): Promise<readonly string[]> {
    const rows = await this.prisma.folieShopStockPreorderQuota.findMany({
      where: { locationId, cap: { gt: 0 } },
      select: { itemRef: true },
      orderBy: { itemRef: "asc" },
    });
    return rows.map((row) => row.itemRef);
  }
}
