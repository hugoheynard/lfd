import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  ManualInvoiceActivitiesReader,
  ManualInvoiceActivityRecorder,
  ManualInvoicePieces,
  ManualInvoiceReclassifier,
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

  async holdActivityOf(invoiceId: string): Promise<string | null> {
    const [row] = await this.prisma.$queryRaw<readonly { readonly activity_id: string }[]>`
      SELECT "activity_id" FROM "public"."manual_invoice"
       WHERE "invoice_id" = ${invoiceId} FOR SHARE`;
    return row?.activity_id ?? null;
  }
}

@Injectable()
export class PrismaManualInvoiceReclassifier extends ManualInvoiceReclassifier {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lock(invoiceId: string): Promise<string | null> {
    const [row] = await this.prisma.$queryRaw<readonly { readonly activity_id: string }[]>`
      SELECT "activity_id" FROM "public"."manual_invoice"
       WHERE "invoice_id" = ${invoiceId} FOR UPDATE`;
    return row?.activity_id ?? null;
  }

  async move(invoiceIds: readonly string[], activityId: string): Promise<void> {
    await this.prisma.manualInvoice.updateMany({
      where: { invoiceId: { in: [...invoiceIds] } },
      data: { activityId },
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
