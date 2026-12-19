import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { RefundWishRepository } from "../domain/ports/refund-wish.repository.js";
import { RefundWish } from "../domain/refund-wish.js";
import { refundWishSnapshotOf } from "./refund-wish.mapper.js";

const PENDING = "pending";

/**
 * Les demandes de remboursement en base. Le verrou d'une validation prend
 * toutes les demandes en attente de la commande, déjà verrouillée elle-même :
 * deux lots qui se croisent s'attendent sur la commande, jamais en croix.
 */
@Injectable()
export class PrismaRefundWishes extends RefundWishRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async pendingOfTicket(ticketId: string): Promise<RefundWish | null> {
    const row = await this.prisma.folieEventRefundWish.findFirst({
      where: { ticketId, state: PENDING },
    });
    return row === null ? null : RefundWish.restore(refundWishSnapshotOf(row));
  }

  async add(wish: RefundWish): Promise<void> {
    await this.prisma.folieEventRefundWish.create({ data: { ...wish.snapshot() } });
  }

  async byIds(ids: readonly string[], legalEntityIds: readonly string[]): Promise<RefundWish[]> {
    const rows = await this.prisma.folieEventRefundWish.findMany({
      where: { id: { in: [...ids] }, legalEntityId: { in: [...legalEntityIds] } },
      orderBy: { id: "asc" },
    });
    return rows.map((row) => RefundWish.restore(refundWishSnapshotOf(row)));
  }

  async pendingForUpdate(purchaseId: string, ids: readonly string[]): Promise<RefundWish[]> {
    await this.prisma.$queryRaw`
      SELECT "id" FROM "folie_event"."refund_wish"
       WHERE "purchase_id" = ${purchaseId} AND "state" = 'pending'
       ORDER BY "id" FOR UPDATE`;
    const rows = await this.prisma.folieEventRefundWish.findMany({
      where: { purchaseId, id: { in: [...ids] }, state: PENDING },
      orderBy: { id: "asc" },
    });
    return rows.map((row) => RefundWish.restore(refundWishSnapshotOf(row)));
  }

  async save(wish: RefundWish): Promise<boolean> {
    const { id, legalEntityId, state, settledAt, settledBy, decisionId, lapseReason } =
      wish.snapshot();
    const { count } = await this.prisma.folieEventRefundWish.updateMany({
      where: { id, legalEntityId, state: PENDING },
      data: { state, settledAt, settledBy, decisionId, lapseReason },
    });
    return count === 1;
  }
}
