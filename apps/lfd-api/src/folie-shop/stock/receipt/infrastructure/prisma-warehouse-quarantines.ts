import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { WarehouseQuarantines, type Quarantine } from "../domain/ports/warehouse-quarantines.js";

/** Les quarantaines en service d'un entrepôt, par nom, et leur adresse de naissance. */
@Injectable()
export class PrismaWarehouseQuarantines extends WarehouseQuarantines {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async activeOf(warehouseId: string): Promise<readonly Quarantine[]> {
    const rows = await this.prisma.folieShopStockLocation.findMany({
      where: { hostedInId: warehouseId, kind: "quarantine", status: "active" },
      select: { id: true, name: true, bins: { where: { founding: true }, select: { id: true } } },
      orderBy: { name: "asc" },
    });
    return rows.flatMap(({ id, name, bins }) =>
      bins.map((bin) => ({ name, place: { locationId: id, binId: bin.id } })),
    );
  }
}
