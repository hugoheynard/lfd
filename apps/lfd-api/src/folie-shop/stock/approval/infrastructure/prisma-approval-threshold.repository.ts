import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ApprovalThreshold } from "../domain/entities/approval-threshold.js";
import { ApprovalThresholdRepository } from "../domain/ports/approval-threshold.repository.js";

/** La seule ligne de la table (`stock_approval_threshold_single`). */
const COMPANY = "company";

@Injectable()
export class PrismaApprovalThresholdRepository extends ApprovalThresholdRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(): Promise<ApprovalThreshold> {
    const row = await this.prisma.folieShopStockApprovalThreshold.findUnique({
      where: { id: COMPANY },
    });
    return row === null
      ? ApprovalThreshold.unset()
      : ApprovalThreshold.rehydrate({
          amountMillicents: row.amountMillicents,
          setBy: row.setBy,
          setAt: row.setAt,
        });
  }

  async save(threshold: ApprovalThreshold): Promise<void> {
    const snapshot = threshold.toPersistence();
    if (snapshot !== null) {
      await this.prisma.folieShopStockApprovalThreshold.upsert({
        where: { id: COMPANY },
        create: { id: COMPANY, ...snapshot },
        update: snapshot,
      });
    }
  }
}
