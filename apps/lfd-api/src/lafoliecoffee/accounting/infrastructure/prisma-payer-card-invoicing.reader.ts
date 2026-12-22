import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PayerCardInvoicingReader } from "../domain/ports/payer-card-invoicing.reader.js";
import type { PayerCardGroupingEntry } from "../domain/services/card-grouping-timeline.js";
import { payerCardGroupingEntryOf } from "./card-invoicing.mapper.js";

/** Adaptateur de lecture de `payer_card_invoicing` — les segments d'un payeur, pour sa fiche. */
@Injectable()
export class PrismaPayerCardInvoicingReader extends PayerCardInvoicingReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async entriesOf(
    legalEntityId: string,
    payerCompanyId: string,
  ): Promise<readonly PayerCardGroupingEntry[]> {
    const rows = await this.prisma.payerCardInvoicing.findMany({
      where: { legalEntityId, payerCompanyId },
      orderBy: { effectiveFrom: "asc" },
    });
    return rows.map(payerCardGroupingEntryOf);
  }
}
