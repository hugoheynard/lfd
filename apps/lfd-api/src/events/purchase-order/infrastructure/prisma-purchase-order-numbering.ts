import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PurchaseOrderCounterSilentError } from "../domain/errors/purchase-order-errors.js";
import { PurchaseOrderNumbering } from "../domain/ports/purchase-order-numbering.js";

/**
 * Le rang suivant de l'année. Une seule instruction : la ligne du compteur reste
 * verrouillée jusqu'au COMMIT, deux événements qui émettent ensemble ne prennent pas
 * le même.
 */
@Injectable()
export class PrismaPurchaseOrderNumbering extends PurchaseOrderNumbering {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async nextRank(year: number): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ last_rank: number }[]>`
      INSERT INTO "events"."purchase_order_counter" ("year", "last_rank")
      VALUES (${year}, 1)
      ON CONFLICT ("year")
      DO UPDATE SET "last_rank" = "purchase_order_counter"."last_rank" + 1
      RETURNING "last_rank"`;
    const rank = rows[0]?.last_rank;
    if (rank === undefined) {
      throw new PurchaseOrderCounterSilentError();
    }
    return rank;
  }
}
