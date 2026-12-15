import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { WriteOffStatus } from "../domain/entities/write-off.js";
import { WriteOffReader, type WriteOffDetail } from "../domain/ports/write-off.reader.js";
import { toSnapshot, WRITE_OFF_PARTS } from "./write-off.mapper.js";

const PARTS = {
  ...WRITE_OFF_PARTS,
  location: { select: { id: true, name: true, kind: true } },
} satisfies Prisma.FolieShopStockWriteOffInclude;

@Injectable()
export class PrismaWriteOffReader extends WriteOffReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(
    statuses: readonly WriteOffStatus[],
    limit: number,
  ): Promise<readonly WriteOffDetail[]> {
    const rows = await this.prisma.folieShopStockWriteOff.findMany({
      where: { status: { in: [...statuses] } },
      include: PARTS,
      orderBy: [{ declaredAt: "desc" }, { id: "desc" }],
      take: limit,
    });
    return rows.map(detailOf);
  }

  async one(id: string): Promise<WriteOffDetail | null> {
    const row = await this.prisma.folieShopStockWriteOff.findUnique({
      where: { id },
      include: PARTS,
    });
    return row === null ? null : detailOf(row);
  }
}

function detailOf({
  location,
  ...row
}: Parameters<typeof toSnapshot>[0] & Pick<WriteOffDetail, "location">): WriteOffDetail {
  const { locationId: _locationId, ...snapshot } = toSnapshot(row);
  return { ...snapshot, location };
}
