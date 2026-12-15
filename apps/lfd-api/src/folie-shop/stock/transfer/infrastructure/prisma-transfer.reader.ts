import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { TransferStatus } from "../domain/entities/transfer-state.js";
import {
  TransferReader,
  type TransferDetail,
  type TransferEnd,
  type TransferRecord,
} from "../domain/ports/transfer.reader.js";
import { dayOf, toSnapshot, TRANSFER_PARTS } from "./transfer.mapper.js";

const ENDS = {
  origin: { select: { id: true, name: true, kind: true } },
  destination: { select: { id: true, name: true, kind: true } },
} as const;

/** Adaptateur Prisma de la lecture des transferts : aucune valeur n'en sort. */
@Injectable()
export class PrismaTransferReader extends TransferReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(statuses: readonly TransferStatus[]): Promise<readonly TransferRecord[]> {
    const rows = await this.prisma.folieShopStockTransfer.findMany({
      where: { status: { in: [...statuses] } },
      include: { ...ENDS, lines: { select: { quantity: true } } },
      orderBy: [{ expectedArrivalOn: { sort: "asc", nulls: "last" } }, { draftedAt: "desc" }],
    });
    return rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      origin: endOf(row.origin),
      destination: endOf(row.destination),
      status: row.status,
      expectedArrivalOn: dayOf(row.expectedArrivalOn),
      pieces: row.lines.reduce((sum, line) => sum + line.quantity, 0),
      draftedAt: row.draftedAt,
      shippedAt: row.shippedAt,
      receivedAt: row.receivedAt,
    }));
  }

  async one(id: string): Promise<TransferDetail | null> {
    const row = await this.prisma.folieShopStockTransfer.findUnique({
      where: { id },
      include: { ...ENDS, ...TRANSFER_PARTS },
    });
    return row === null
      ? null
      : {
          state: toSnapshot(row),
          origin: endOf(row.origin),
          destination: endOf(row.destination),
        };
  }
}

function endOf({ id, name, kind }: TransferEnd): TransferEnd {
  return { id, name, kind };
}
