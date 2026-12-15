import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { LocationUniqueness } from "../domain/ports/location-uniqueness.js";

/** Adaptateur Prisma des deux unicités ; les mêmes conditions que les index partiels de la base. */
@Injectable()
export class PrismaLocationUniqueness extends LocationUniqueness {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async transitExists(): Promise<boolean> {
    return (await this.prisma.folieShopStockLocation.count({ where: { kind: "transit" } })) > 0;
  }

  async hasActiveOnline(hostId: string): Promise<boolean> {
    const count = await this.prisma.folieShopStockLocation.count({
      where: { kind: "online", status: "active", hostedInId: hostId },
    });
    return count > 0;
  }
}
