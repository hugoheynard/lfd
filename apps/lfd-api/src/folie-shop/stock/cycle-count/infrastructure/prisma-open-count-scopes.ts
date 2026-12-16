import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { OPEN_COUNTS, type CountScope } from "../../count/domain/entities/count-state.js";
import { scopeOf } from "../../count/infrastructure/stock-count.mapper.js";
import { OpenCountScopes } from "../domain/ports/open-count-scopes.js";

@Injectable()
export class PrismaOpenCountScopes extends OpenCountScopes {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async at(locationId: string): Promise<readonly CountScope[]> {
    const rows = await this.prisma.folieShopStockCount.findMany({
      where: { locationId, status: { in: [...OPEN_COUNTS] } },
      select: { scope: true, scopeRefs: true },
    });
    return rows.map(scopeOf);
  }
}
