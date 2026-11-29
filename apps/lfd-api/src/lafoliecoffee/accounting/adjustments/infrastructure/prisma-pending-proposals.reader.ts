import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PendingProposalsReader } from "../domain/ports/pending-proposals.reader.js";

/** Les sorts d'une proposition vivante : celle qui retient la commande. */
const LIVE_STATUSES = ["pending", "executing"];

/**
 * Les propositions vivantes de ces commandes, en une lecture simple — sans
 * `FOR UPDATE` : l'émission la relit sous le verrou de ses lignes `orders`,
 * et la validation prend la proposition avant elles.
 */
@Injectable()
export class PrismaPendingProposalsReader extends PendingProposalsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async pendingAmong(orderIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    if (orderIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.accountingAdjustmentProposal.findMany({
      where: { orderId: { in: [...orderIds] }, status: { in: LIVE_STATUSES } },
      select: { orderId: true, proposedAt: true },
    });
    return new Map(rows.map((row) => [row.orderId, row.proposedAt]));
  }
}
