import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  ManualInvoiceActivitiesReader,
  ManualInvoiceActivityRecorder,
  ManualInvoicePieces,
  type ManualInvoiceActivity,
  type ManualInvoicePiece,
} from "../domain/ports/manual-invoice-activities.js";

@Injectable()
export class PrismaManualInvoiceActivityRecorder extends ManualInvoiceActivityRecorder {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async record(activity: ManualInvoiceActivity): Promise<void> {
    await this.prisma.manualInvoice.create({
      data: {
        invoiceId: activity.invoiceId,
        activityId: activity.activityId,
        createdAt: activity.recordedAt,
      },
    });
  }
}

@Injectable()
export class PrismaManualInvoiceActivitiesReader extends ManualInvoiceActivitiesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async activitiesOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (invoiceIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.manualInvoice.findMany({
      where: { invoiceId: { in: [...invoiceIds] } },
      select: { invoiceId: true, activityId: true },
    });
    return new Map(rows.map((row) => [row.invoiceId, row.activityId]));
  }
}

@Injectable()
export class PrismaManualInvoicePieces extends ManualInvoicePieces {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async pieces(activityId?: string): Promise<readonly ManualInvoicePiece[]> {
    return this.prisma.manualInvoice.findMany({
      where: activityId === undefined ? {} : { activityId },
      select: { invoiceId: true, activityId: true },
      orderBy: { createdAt: "desc" },
    });
  }
}
