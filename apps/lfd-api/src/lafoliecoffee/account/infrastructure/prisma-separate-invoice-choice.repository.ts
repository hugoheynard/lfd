import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { SeparateInvoiceChoice } from "../domain/entities/separate-invoice-choice.js";
import { SeparateInvoiceChoiceRepository } from "../domain/ports/separate-invoice-choice.repository.js";
import { readSeparateInvoiceChoiceRows } from "./separate-invoice-choice.rows.js";

/**
 * Écrit et relit `company_separate_invoice_choice` — une ligne par société
 * réglée. Refermer garde la ligne et la trace de qui a fermé.
 */
@Injectable()
export class PrismaSeparateInvoiceChoiceRepository extends SeparateInvoiceChoiceRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(companyId: string, at: Date): Promise<SeparateInvoiceChoice | null> {
    const rows = await readSeparateInvoiceChoiceRows(this.prisma, companyId, at);
    return rows === null
      ? null
      : SeparateInvoiceChoice.of({
          company: rows.company,
          enabled: rows.choice?.enabled ?? false,
          payer: rows.payer,
          inHouse: rows.inHouse,
        });
  }

  async save(choice: SeparateInvoiceChoice): Promise<void> {
    const { change, company } = choice;
    if (change === null) {
      return;
    }
    const columns = {
      enabled: change.enabled,
      recordedAt: change.recordedAt,
      recordedByStaffId: change.recordedBy.staffUserId,
      recordedByName: change.recordedBy.name,
      recordedByRole: change.recordedBy.role,
    };
    await this.prisma.companySeparateInvoiceChoice.upsert({
      where: { companyId: company.id },
      create: { companyId: company.id, ...columns },
      update: columns,
    });
  }
}
