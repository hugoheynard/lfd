import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { StockDocumentNumberingError } from "../domain/numbering-errors.js";
import {
  StockDocumentNumbering,
  type StockDocumentSeries,
} from "../domain/ports/stock-document-numbering.js";

/** Le compteur en une instruction, sous le verrou de sa ligne : jamais deux fois le même numéro. */
@Injectable()
export class PrismaStockDocumentNumbering extends StockDocumentNumbering {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async next(series: StockDocumentSeries, year: number): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ last: number }[]>`
      INSERT INTO "folie_shop"."stock_document_counter" ("series", "year", "last")
      VALUES (${series}::"folie_shop"."stock_document_series", ${year}, 1)
      ON CONFLICT ("series", "year") DO UPDATE SET "last" = "stock_document_counter"."last" + 1
      RETURNING "last"`;
    const last = rows[0]?.last;
    if (last === undefined) {
      throw new StockDocumentNumberingError(year);
    }
    return last;
  }
}
