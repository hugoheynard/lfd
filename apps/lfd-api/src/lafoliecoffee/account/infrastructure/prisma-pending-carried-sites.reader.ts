import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PendingCarriedSitesReader } from "../domain/ports/pending-carried-sites.reader.js";

/**
 * Les suivis `billing` qui couvrent `at` (début inclus, fin exclue, la borne
 * de `followsAt`) et dont le suiveur est en attente et non supprimé, en une
 * requête par l'index sur `parent_id`.
 */
@Injectable()
export class PrismaPendingCarriedSitesReader extends PendingCarriedSitesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async pendingBillingFollowersOf(parentId: string, at: Date): Promise<readonly string[]> {
    const rows = await this.prisma.companyFollow.findMany({
      where: {
        parentId,
        aspect: "billing",
        validFrom: { lte: at },
        OR: [{ validTo: null }, { validTo: { gt: at } }],
        company: { status: "pending", archivedAt: null },
      },
      select: { companyId: true },
      orderBy: { companyId: "asc" },
    });
    return rows.map((row) => row.companyId);
  }
}
