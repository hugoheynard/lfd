import type { FolieEventPublicTransferView } from "@lfd/folie-event-contracts";
import { Injectable } from "@nestjs/common";

import { TransferRules, type EventTransferRules } from "../../../programme/channels/index.js";
import { PurchaseTicketsReader } from "../../refunds/domain/ports/purchase-tickets.reader.js";
import { rescheduledRefundWindow } from "../../refunds/domain/rescheduled-refund-window.js";
import type { HolderTickets } from "../../tickets/domain/ports/holder-tickets.reader.js";
import { standingFrom } from "../../tickets/domain/ticket-lineage.js";
import type { TicketSnapshot } from "../../tickets/domain/ticket.js";
import { TicketTransferReader } from "../domain/ports/ticket-transfer.reader.js";

/**
 * **Ce que « mes billets » dit de la cession** (`plan-e6.md`, § 5), billet par
 * billet : je peux le donner, je l'ai proposé, je l'ai donné. Du nouveau
 * porteur, le nom que le donneur a lui-même écrit ; jamais son billet.
 */
@Injectable()
export class TicketTransferViews {
  constructor(
    private readonly transfers: TicketTransferReader,
    private readonly rules: TransferRules,
    private readonly purchaseTickets: PurchaseTicketsReader,
  ) {}

  /** Par identifiant de billet ; un billet absent n'a rien à dire. */
  async of(
    found: HolderTickets,
    at: Date,
  ): Promise<ReadonlyMap<string, FolieEventPublicTransferView>> {
    const latest = await this.transfers.latestOf(found.tickets.map(({ id }) => id));
    const rules = await this.rules.of(found.eventId);
    const paidTickets = await this.paidTicketsOf(found);
    const views = new Map<string, FolieEventPublicTransferView>();
    for (const ticket of found.tickets) {
      const transfer = latest.get(ticket.id);
      const recipientName = transfer?.recipient?.name ?? "";
      if (ticket.cancellationReason === "transferred") {
        const refundUntil = refundUntilOf(ticket, paidTickets, at);
        views.set(ticket.id, { state: "given", recipientName, refundUntil });
      } else if (ticket.state === "valid" && at.getTime() < ticket.print.startsAt.getTime()) {
        if (transfer?.state === "offered") {
          views.set(ticket.id, { state: "offered", recipientName });
        } else if (isGivable(ticket, rules)) {
          views.set(ticket.id, { state: "allowed" });
        }
      }
    }
    return views;
  }

  /** Toute la commande, billets donnés compris ; lue seulement si l'un l'a été. */
  private async paidTicketsOf(found: HolderTickets): Promise<readonly TicketSnapshot[]> {
    const { holder, legalEntityId, tickets } = found;
    if (
      holder.kind !== "purchase" ||
      !tickets.some(({ cancellationReason }) => cancellationReason === "transferred")
    ) {
      return [];
    }
    const all = await this.purchaseTickets.ofPurchase(holder.id, legalEntityId);
    return all.tickets.map((ticket) => ticket.snapshot());
  }
}

function isGivable(ticket: TicketSnapshot, rules: EventTransferRules | null): boolean {
  return (
    rules !== null &&
    rules.transferAllowed &&
    (ticket.print.mention !== "invitation" || rules.transferInvitations)
  );
}

/** Le dernier jour où le payeur peut demander l'argent d'un billet donné ; `null` : rien à demander. */
function refundUntilOf(
  given: TicketSnapshot,
  paidTickets: readonly TicketSnapshot[],
  at: Date,
): string | null {
  const standing = standingFrom(given.id, paidTickets);
  if (standing === null || !standing.rescheduled || standing.ticket.state !== "valid") {
    return null;
  }
  const { lastDay, closesAt } = rescheduledRefundWindow(standing.ticket.print.startsAt);
  return at.getTime() < closesAt.getTime() ? lastDay : null;
}
