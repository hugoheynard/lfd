import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PeriodQuotePayersReader } from "../../orders/domain/ports/period-quote-payers.reader.js";
import { answersOnPeriodQuote } from "../../orders/domain/services/budget-commitment-rule.js";
import { PAYER_TERMS_SELECT, payerTermsOf } from "./prisma-payer-commitment-requirements.js";

/** Les payeurs sur devis de période d'un lot : une lecture, jugée par `payerTermsOf`. */
@Injectable()
export class PrismaPeriodQuotePayersReader extends PeriodQuotePayersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async among(payerCompanyIds: readonly string[]): Promise<ReadonlySet<string>> {
    const ids = [...new Set(payerCompanyIds)];
    if (ids.length === 0) {
      return new Set();
    }
    const companies = await this.prisma.company.findMany({
      where: { id: { in: ids } },
      select: { id: true, ...PAYER_TERMS_SELECT },
    });
    return new Set(
      companies
        .filter((company) => answersOnPeriodQuote(payerTermsOf(company)))
        .map((company) => company.id),
    );
  }
}
