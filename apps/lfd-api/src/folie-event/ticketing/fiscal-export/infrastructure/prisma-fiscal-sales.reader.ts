import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { FiscalPeriod } from "../domain/fiscal-period.js";
import type { FiscalSale } from "../domain/fiscal-sale.js";
import { FiscalSalesReader } from "../domain/ports/fiscal-sales.reader.js";
import { fiscalSalesOf } from "./fiscal-sales.sql.js";

/** Les ventes d'origine en une requête, sur `folie_event` seul : la ligne a déjà la forme du domaine. */
@Injectable()
export class PrismaFiscalSalesReader extends FiscalSalesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  of(legalEntityId: string, period: FiscalPeriod): Promise<readonly FiscalSale[]> {
    return this.prisma.$queryRaw<readonly FiscalSale[]>(
      fiscalSalesOf(legalEntityId, period.startsAt, period.endsBefore),
    );
  }
}
