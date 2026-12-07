import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  OrderAdjustmentTrailReader,
  type OrderAdjustmentTrailRecord,
} from "../domain/ports/order-adjustment-trail.reader.js";
import {
  DRAFT_TRAIL_SELECT,
  LEDGER_TRAIL_SELECT,
  PROPOSAL_TRAIL_SELECT,
  draftTrailOf,
  ledgerTrailOf,
  proposalTrailOf,
} from "./adjustment-trail.rows.js";

/** Le sort d'un brouillon encore en saisie (CHECK `accounting_adjustment_draft_status_known`). */
const OPEN = "open";

/**
 * L'adaptateur de {@link OrderAdjustmentTrailReader} : une requête par table,
 * par l'index `order_id` de chacune, en parallèle. Les propositions sont
 * toutes lues, quel que soit leur sort ; les brouillons, ouverts seulement —
 * un brouillon proposé se lit par sa proposition, un abandonné n'a rien fait.
 */
@Injectable()
export class PrismaOrderAdjustmentTrailReader extends OrderAdjustmentTrailReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async trailOf(orderId: string): Promise<OrderAdjustmentTrailRecord> {
    const [ledger, proposals, drafts] = await Promise.all([
      this.prisma.accountingAdjustment.findMany({
        where: { orderId },
        orderBy: { recordedAt: "asc" },
        select: LEDGER_TRAIL_SELECT,
      }),
      this.prisma.accountingAdjustmentProposal.findMany({
        where: { orderId },
        orderBy: { proposedAt: "asc" },
        select: PROPOSAL_TRAIL_SELECT,
      }),
      this.prisma.accountingAdjustmentDraft.findMany({
        where: { orderId, status: OPEN },
        orderBy: { updatedAt: "asc" },
        select: DRAFT_TRAIL_SELECT,
      }),
    ]);
    return {
      ledger: ledger.map(ledgerTrailOf),
      proposals: proposals.map(proposalTrailOf),
      drafts: drafts.map(draftTrailOf),
    };
  }
}
