import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { StockPlace } from "../../ledger/domain/stock-posting-line.js";
import { TransitPlace } from "../domain/ports/transit-place.js";

/** Le transit, unique en base (`stock_location_single_transit`), et son adresse de naissance. */
@Injectable()
export class PrismaTransitPlace extends TransitPlace {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find(): Promise<StockPlace | null> {
    const bin = await this.prisma.folieShopStockBin.findFirst({
      where: { founding: true, location: { kind: "transit" } },
      select: { id: true, locationId: true },
    });
    return bin === null ? null : { locationId: bin.locationId, binId: bin.id };
  }
}
