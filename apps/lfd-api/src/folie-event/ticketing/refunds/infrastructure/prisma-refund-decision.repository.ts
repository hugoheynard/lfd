import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { RefundDecision } from "../domain/refund-decision.js";
import { RefundDecisionRepository } from "../domain/ports/refund-decision.repository.js";

@Injectable()
export class PrismaRefundDecisionRepository extends RefundDecisionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(decision: RefundDecision): Promise<void> {
    const { lines, paymentRequestIds, ...row } = decision.snapshot();
    await this.prisma.folieEventRefundDecision.create({
      data: { ...row, paymentRequestIds: [...paymentRequestIds] },
    });
    if (lines.length > 0) {
      await this.prisma.folieEventRefundDecisionLine.createMany({
        data: lines.map((line) => ({ ...line, decisionId: row.id })),
      });
    }
  }
}
