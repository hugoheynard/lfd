import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { WholePurchaseRefunds } from "../domain/ports/whole-purchase-refunds.reader.js";

/** La portée écrite par la décision ; une valeur de donnée, elle garde son nom. */
const WHOLE_PURCHASE = "whole_purchase";

@Injectable()
export class PrismaWholePurchaseRefunds extends WholePurchaseRefunds {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async isWholePurchaseRefunded(purchaseId: string): Promise<boolean> {
    const found = await this.prisma.folieEventRefundDecision.findFirst({
      where: { purchaseId, scope: WHOLE_PURCHASE },
      select: { id: true },
    });
    return found !== null;
  }
}
