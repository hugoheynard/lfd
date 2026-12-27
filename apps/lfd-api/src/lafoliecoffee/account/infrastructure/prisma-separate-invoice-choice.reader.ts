import type { SeparateInvoiceChoiceView } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { SeparateInvoiceChoiceReader } from "../domain/ports/separate-invoice-choice.reader.js";
import { readSeparateInvoiceChoiceRows } from "./separate-invoice-choice.rows.js";

/**
 * Le réglage pour la carte de la fiche client — la même lecture que le geste.
 * Lecture **cross-tenant** assumée, comme le reste de la fiche staff.
 */
@Injectable()
export class PrismaSeparateInvoiceChoiceReader extends SeparateInvoiceChoiceReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async read(companyId: string, at: Date): Promise<SeparateInvoiceChoiceView | null> {
    const rows = await readSeparateInvoiceChoiceRows(this.prisma, companyId, at);
    if (rows === null) {
      return null;
    }
    const { choice, inHouse, payer } = rows;
    return {
      companyId,
      enabled: choice?.enabled ?? false,
      payer: payer === null ? null : { companyId: payer.id, name: payer.name },
      inHouse,
      recordedBy:
        choice === null ? null : { name: choice.recordedByName, role: choice.recordedByRole },
      recordedAt: choice?.recordedAt.toISOString() ?? null,
    };
  }
}
