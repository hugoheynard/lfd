import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TransferNumberingError } from "../domain/errors/transfer-errors.js";
import { TransferNumbering } from "../domain/ports/transfer-numbering.js";

/** Le compteur en une instruction, sous le verrou de sa ligne : deux brouillons ne tirent jamais le même numéro. */
@Injectable()
export class PrismaTransferNumbering extends TransferNumbering {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async next(year: number): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ last: number }[]>`
      INSERT INTO "folie_shop"."stock_transfer_counter" ("year", "last")
      VALUES (${year}, 1)
      ON CONFLICT ("year") DO UPDATE SET "last" = "stock_transfer_counter"."last" + 1
      RETURNING "last"`;
    const last = rows[0]?.last;
    if (last === undefined) {
      throw new TransferNumberingError(year);
    }
    return last;
  }
}
