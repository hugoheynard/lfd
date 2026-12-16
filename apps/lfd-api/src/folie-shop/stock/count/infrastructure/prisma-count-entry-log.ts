import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CountEntryLog } from "../domain/ports/count-entry-log.js";

@Injectable()
export class PrismaCountEntryLog extends CountEntryLog {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async known(countId: string, entryIds: readonly string[]): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.folieShopStockCountEntry.findMany({
      where: { countId, entryId: { in: [...entryIds] } },
      select: { entryId: true },
    });
    return new Set(rows.map((row) => row.entryId));
  }
}
