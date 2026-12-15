import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PurchaseOrderNumberingError } from "../domain/errors/purchase-order-errors.js";
import { PurchaseOrderNumbering } from "../domain/ports/purchase-order-numbering.js";

/**
 * Le compteur en une instruction : l'insertion de la première commande de
 * l'année, ou l'incrément de la ligne, sous le verrou de la ligne. Deux
 * brouillons simultanés ne tirent jamais le même numéro.
 */
@Injectable()
export class PrismaPurchaseOrderNumbering extends PurchaseOrderNumbering {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async next(year: number): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ last: number }[]>`
      INSERT INTO "folie_shop"."purchase_order_counter" ("year", "last")
      VALUES (${year}, 1)
      ON CONFLICT ("year") DO UPDATE SET "last" = "purchase_order_counter"."last" + 1
      RETURNING "last"`;
    const last = rows[0]?.last;
    if (last === undefined) {
      throw new PurchaseOrderNumberingError(year);
    }
    return last;
  }
}
