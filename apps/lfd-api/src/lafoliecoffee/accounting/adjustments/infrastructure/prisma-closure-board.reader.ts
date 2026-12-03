import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { InvoiceableOrder } from "../../domain/services/monthly-invoicing.js";
import type { InvoicingProgress } from "../../domain/services/pending-order-cycle.js";
import { budgetCommitmentOf } from "../../../../invoicing/invoice/domain/value-objects/invoice-budget-commitment.js";
import { invoicingProgress } from "../../infrastructure/cycle-order-membership.js";
import {
  readInvoicingBase,
  readInvoicingBaseAmong,
} from "../../infrastructure/invoicing-base.reading.js";
import {
  BLOCKED_OUTCOME,
  ISSUED_OUTCOME,
  mandateIdOfColumn,
} from "../../infrastructure/prisma-monthly-invoice-outcomes.js";
import {
  ClosureBoardReader,
  type ClosureOrder,
  type ClosureOutcome,
} from "../domain/ports/closure-board.reader.js";
import type { PointableOrdersReader } from "../domain/ports/pointable-orders.reader.js";

/**
 * Ce que la vue par clôture et le pointage lisent de la facture : l'assiette
 * de l'émission (`readInvoicingBase`, la même lecture que la facture), où en
 * est la facture, et ses issues rangées. Une classe pour les deux ports, liés
 * chacun par `useExisting`.
 */
@Injectable()
export class PrismaClosureBoardReader extends ClosureBoardReader implements PointableOrdersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ordersBetween(from: Date, to: Date): Promise<readonly ClosureOrder[]> {
    return readInvoicingBase(this.prisma, from, to);
  }

  progress(): Promise<InvoicingProgress> {
    return invoicingProgress(this.prisma);
  }

  async outcomesSince(legalEntityId: string, from: Date): Promise<readonly ClosureOutcome[]> {
    const rows = await this.prisma.invoiceMonthlyOutcome.findMany({
      where: {
        legalEntityId,
        periodClosesAt: { gte: from },
        outcome: { in: [ISSUED_OUTCOME, BLOCKED_OUTCOME] },
      },
      orderBy: [{ periodClosesAt: "asc" }, { payerCompanyId: "asc" }],
      select: {
        periodClosesAt: true,
        payerCompanyId: true,
        payerName: true,
        mandateId: true,
        budgetCommitmentNumber: true,
        budgetCommitmentServiceCode: true,
        outcome: true,
        message: true,
        recordedAt: true,
      },
    });
    return rows.map((row) => ({
      closesAt: row.periodClosesAt,
      payerId: row.payerCompanyId,
      payerName: row.payerName,
      mandateId: mandateIdOfColumn(row.mandateId),
      budgetCommitment: budgetCommitmentOf(
        row.budgetCommitmentNumber,
        row.budgetCommitmentServiceCode,
      ),
      outcome: row.outcome === ISSUED_OUTCOME ? "issued" : "blocked",
      message: row.message,
      recordedAt: row.recordedAt,
    }));
  }

  async amongIds(orderIds: readonly string[]): Promise<readonly InvoiceableOrder[]> {
    const base = await readInvoicingBaseAmong(this.prisma, orderIds);
    return base.map((row) => row.order);
  }
}
