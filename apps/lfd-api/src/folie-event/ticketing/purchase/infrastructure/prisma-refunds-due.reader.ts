import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { RefundsDueReader, type RefundDue } from "../domain/ports/refunds-due.reader.js";
import type { PurchaseSnapshot, PurchaseTicketTally } from "../domain/purchase.js";
import { purchaseSnapshotOf } from "./purchase.mapper.js";

/** Les billets annulés qui laissent de l'argent encaissé : par l'équipe, ou avec la soirée. */
const REFUNDABLE_CANCELLATIONS = ["cancelled_by_team", "event_cancelled"];

/** Revendu : l'argent dû à son vendeur se lit sur l'annonce, pas sur le billet. */
const RESOLD = "resold";
/** Une décision qui a déjà rendu toute la commande : plus rien n'est dû. */
const WHOLE = { scope: "whole_purchase" };

/** Un billet annulé dont l'argent reste encaissé : aucune décision ne l'a encore rendu. */
const MONEY_STILL_KEPT = {
  cancellationReason: { in: REFUNDABLE_CANCELLATIONS },
  refundLine: { is: null },
};

/**
 * Une requête par lecture, le mur dans le `where` : les commandes de
 * l'événement payées sans place, et celles qui ont un billet annulé — tant
 * qu'aucune décision de remboursement ne les a rendus (`plan-e5.md`, § 6.2).
 */
@Injectable()
export class PrismaRefundsDueReader extends RefundsDueReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofEvent(eventId: string, legalEntityId: string): Promise<readonly RefundDue[]> {
    const due = [
      ...(await this.cancelledOf(eventId, legalEntityId)),
      ...(await this.resoldOf(eventId, legalEntityId)),
    ];
    return due.sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime());
  }

  /** Le vendeur de chaque billet revendu qu'aucune décision n'a remboursé, au montant de l'annonce. */
  private async resoldOf(eventId: string, legalEntityId: string): Promise<readonly RefundDue[]> {
    const rows = await this.prisma.folieEventResaleListing.findMany({
      where: {
        eventId,
        legalEntityId,
        state: "sold",
        refundDecision: { is: null },
        ticket: { purchase: { is: { state: "paid", refundDecisions: { none: WHOLE } } } },
      },
      include: { ticket: { select: { purchase: true } } },
      orderBy: [{ settledAt: "asc" }, { id: "asc" }],
    });
    return rows.flatMap(({ id, dueCents, ticket }) =>
      ticket.purchase === null || dueCents === null
        ? []
        : dueOf(purchaseSnapshotOf(ticket.purchase), {
            reason: "resold",
            cancelledTickets: 1,
            dueCents,
            resaleListingId: id,
          }),
    );
  }

  private async cancelledOf(eventId: string, legalEntityId: string): Promise<readonly RefundDue[]> {
    const rows = await this.prisma.folieEventPurchase.findMany({
      where: {
        eventId,
        legalEntityId,
        OR: [
          { state: "paid_unfulfilled", refundDecisions: { none: {} } },
          { state: "paid", tickets: { some: MONEY_STILL_KEPT } },
        ],
      },
      include: {
        tickets: { where: MONEY_STILL_KEPT, select: { printPriceCents: true } },
      },
      orderBy: [{ paidAt: "asc" }, { id: "asc" }],
    });
    return rows.flatMap(({ tickets, ...row }) => {
      const purchase = purchaseSnapshotOf(row);
      const unfulfilled = purchase.state === "paid_unfulfilled";
      return dueOf(purchase, {
        reason: unfulfilled ? "unfulfilled" : "tickets_cancelled",
        cancelledTickets: tickets.length,
        dueCents: unfulfilled
          ? purchase.totalCents
          : tickets.reduce((total, { printPriceCents }) => total + printPriceCents, 0),
        resaleListingId: null,
      });
    });
  }

  async ticketsOf(purchaseId: string, legalEntityId: string): Promise<PurchaseTicketTally> {
    const mine = { purchaseId, legalEntityId };
    const tickets = this.prisma.folieEventTicket;
    return {
      cancelled: await tickets.count({ where: { ...mine, ...MONEY_STILL_KEPT } }),
      resold: await tickets.count({
        where: { ...mine, cancellationReason: RESOLD, refundLine: { is: null } },
      }),
      valid: await tickets.count({ where: { ...mine, state: "valid" } }),
    };
  }
}

function dueOf(
  purchase: PurchaseSnapshot,
  owed: Pick<RefundDue, "reason" | "cancelledTickets" | "dueCents" | "resaleListingId">,
): readonly RefundDue[] {
  const { id, name, email, totalCents, cardAccount, state, paidAt, overbooked } = purchase;
  return paidAt === null
    ? []
    : [
        {
          purchaseId: id,
          name,
          email,
          totalCents,
          cardAccount,
          state,
          paidAt,
          overbooked,
          ...owed,
        },
      ];
}
