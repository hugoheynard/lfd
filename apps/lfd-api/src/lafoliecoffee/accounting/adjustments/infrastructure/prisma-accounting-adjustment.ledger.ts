import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { AccountingAdjustment } from "../domain/entities/accounting-adjustment.js";
import { AccountingAdjustmentLedger } from "../domain/ports/accounting-adjustment.ledger.js";

/**
 * La trace des rattrapages : une ligne créée, jamais mise à jour — la base
 * refuse l'une et l'autre (`accounting_adjustment_append_only`). Écrite par
 * le client de la transaction ambiante, avec le fait qu'elle trace.
 */
@Injectable()
export class PrismaAccountingAdjustmentLedger extends AccountingAdjustmentLedger {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async record(adjustment: AccountingAdjustment): Promise<void> {
    await this.prisma.accountingAdjustment.create({
      data: {
        id: adjustment.id,
        orderId: adjustment.orderId,
        gesture: adjustment.gesture,
        reasonCode: adjustment.reason.code,
        reason: adjustment.reason.describe(),
        staffUserId: adjustment.staffUserId,
        recordedAt: adjustment.recordedAt,
        intentKey: adjustment.intentKey,
        proposalId: adjustment.approval?.proposalId ?? null,
        approvedByStaffId: adjustment.approval?.approvedByStaffId ?? null,
        selfApproved: adjustment.approval?.selfApproved ?? null,
        selfApprovalGround: adjustment.approval?.selfApprovalGround ?? null,
        // Vide : la colonne reste NULL (CHECK `accounting_adjustment_line_reasons_shape`).
        lineReasons:
          adjustment.lineReasons.length === 0
            ? Prisma.DbNull
            : adjustment.lineReasons.map((line) => ({ ...line })),
      },
    });
  }
}
