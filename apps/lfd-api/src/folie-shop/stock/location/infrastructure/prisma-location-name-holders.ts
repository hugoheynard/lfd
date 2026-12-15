import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { LocationNameHolders } from "../domain/ports/location-name-holders.js";

@Injectable()
export class PrismaLocationNameHolders extends LocationNameHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async nameTaken(name: string, exceptId: string): Promise<boolean> {
    const holders = await this.prisma.$queryRaw<{ readonly id: string }[]>`
      SELECT "id" FROM "folie_shop"."stock_location"
      WHERE lower("name") = lower(${name}) AND "status" = 'active' AND "id" <> ${exceptId}
      LIMIT 1`;
    return holders.length > 0;
  }
}
