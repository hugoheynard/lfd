import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { SeparateInvoiceChoicePolicy } from "../../orders/domain/ports/separate-invoice-choice-policy.js";

/** Le réglage d'un payeur, lu là où le compte le range ; pas de ligne = fermé. */
@Injectable()
export class PrismaSeparateInvoiceChoicePolicy extends SeparateInvoiceChoicePolicy {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async isOpenFor(payerCompanyId: string): Promise<boolean> {
    const choice = await this.prisma.companySeparateInvoiceChoice.findUnique({
      where: { companyId: payerCompanyId },
      select: { enabled: true },
    });
    return choice?.enabled ?? false;
  }
}
