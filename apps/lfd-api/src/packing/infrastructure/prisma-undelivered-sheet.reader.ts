import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import { FIRST_SHIPMENT_RANK } from "../../production/channels/packing/index.js";
import {
  UndeliveredSheetReader,
  type UndeliveredSheetFacts,
} from "../domain/ports/undelivered-sheet.reader.js";

/** `packing_order` et ses contenants vivants, une lecture, sans verrou. */
@Injectable()
export class PrismaUndeliveredSheetReader extends UndeliveredSheetReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async factsOf(serviceDay: string, orderId: string): Promise<UndeliveredSheetFacts | null> {
    const row = await this.prisma.packingOrder.findUnique({
      where: { serviceDay_orderId_rank: { serviceDay, orderId, rank: FIRST_SHIPMENT_RANK } },
      select: {
        withdrawnAt: true,
        packedAt: true,
        containerMode: true,
        containers: { where: { voidedAt: null }, select: { binId: true } },
      },
    });
    if (row === null) {
      return null;
    }
    return {
      withdrawn: row.withdrawnAt !== null,
      packedAt: row.packedAt,
      listed: row.containerMode === "listed",
      liveBinIds: row.containers.flatMap((container) =>
        container.binId === null ? [] : [container.binId],
      ),
    };
  }
}
