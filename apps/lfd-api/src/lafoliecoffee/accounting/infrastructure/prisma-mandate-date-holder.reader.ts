import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  MandateDateHolderReader,
  type MandateDateHolder,
} from "../domain/ports/mandate-date-holder.reader.js";
import { mandateDateHolderOf } from "../domain/services/mandate-date-holder.js";

/** Les lots, les exports et les essais qui portent un mandat, tous états compris. */
@Injectable()
export class PrismaMandateDateHolderReader extends MandateDateHolderReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async holderOf(mandateId: string): Promise<MandateDateHolder | null> {
    const batched = await this.prisma.collectionBatchLine.findMany({
      where: { mandateId },
      select: { batch: { select: { status: true, constitutedAt: true, lastDownloadedAt: true } } },
    });
    const exported = await this.prisma.mandateBankExportLine.findMany({
      where: { mandateId },
      select: {
        export: {
          select: { createdAt: true, importedAt: true, abandonedAt: true, lastDownloadedAt: true },
        },
      },
    });
    const tests = await this.prisma.collectionTest.count({ where: { mandateId } });
    return mandateDateHolderOf(
      [
        ...batched.map(({ batch }) => ({
          kind: "batch" as const,
          createdAt: batch.constitutedAt,
          withdrawn: batch.status === "cancelled",
          concluded: batch.status === "deposited" || batch.status === "rejected_by_bank",
          lastDownloadedAt: batch.lastDownloadedAt,
        })),
        ...exported.map(({ export: file }) => ({
          kind: "export" as const,
          createdAt: file.createdAt,
          withdrawn: file.abandonedAt !== null,
          concluded: file.importedAt !== null,
          lastDownloadedAt: file.lastDownloadedAt,
        })),
      ],
      tests > 0,
    );
  }
}
