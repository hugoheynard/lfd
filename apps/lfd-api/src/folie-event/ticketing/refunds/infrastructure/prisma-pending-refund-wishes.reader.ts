import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ticketSnapshotOf } from "../../tickets/infrastructure/ticket.mapper.js";
import { ticketTextIn } from "../../tickets/domain/ticket-holder.js";
import { purchaseSnapshotOf } from "../../purchase/infrastructure/purchase.mapper.js";
import {
  PendingRefundWishesReader,
  type PendingRefundWish,
} from "../domain/ports/pending-refund-wishes.reader.js";
import { isPurchaseClosed } from "../domain/refund-wish.js";

/**
 * Une requête, le mur dans le `where` : les demandes en attente de
 * l'événement, avec leur billet, sa ligne de remboursement s'il en a une, et
 * leur commande, ses décisions sur toute la commande comprises.
 */
@Injectable()
export class PrismaPendingRefundWishesReader extends PendingRefundWishesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofEvent(eventId: string, legalEntityId: string): Promise<readonly PendingRefundWish[]> {
    const rows = await this.prisma.folieEventRefundWish.findMany({
      where: { eventId, legalEntityId, state: "pending" },
      include: {
        ticket: { include: { refundLine: { select: { decisionId: true } } } },
        purchase: {
          include: {
            refundDecisions: { where: { scope: "whole_purchase" }, select: { id: true } },
          },
        },
      },
      orderBy: [{ requestedAt: "asc" }, { id: "asc" }],
    });
    return rows.map(({ ticket: ticketRow, purchase: purchaseRow, ...wish }) => {
      const ticket = ticketSnapshotOf(ticketRow);
      const purchase = purchaseSnapshotOf(purchaseRow);
      return {
        id: wish.id,
        purchaseId: wish.purchaseId,
        buyerName: purchase.name,
        requestedAt: wish.requestedAt,
        ticketCode: ticket.code,
        ticketTypeName: ticketTextIn(ticket.print.ticketTypeName, "fr"),
        startsAt: ticket.print.startsAt,
        priceCents: ticket.print.priceCents,
        ticket: {
          id: ticket.id,
          purchaseId: ticket.purchaseId,
          legalEntityId: ticket.legalEntityId,
          eventId: ticket.eventId,
          state: ticket.state,
          refunded: ticketRow.refundLine !== null,
          rescheduled: ticket.cancellationReason === "rescheduled",
          // Ne se juge qu'à la demande ; celle-ci est déjà faite.
          reissued: false,
          purchaseClosed: isPurchaseClosed(purchase.state, purchaseRow.refundDecisions.length > 0),
        },
      };
    });
  }
}
