import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PurchaseReader } from "../../purchase/domain/ports/purchase.reader.js";
import { TeamPurchaseNotFoundError } from "../../purchase/domain/purchase-errors.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { PurchaseTicketsReader } from "../domain/ports/purchase-tickets.reader.js";
import { refundBlockOf } from "../domain/refund-blocks.js";
import type { FolieEventRefundTotalView } from "./refund.views.js";
import { purchasedTicketOf } from "./purchase-refunds.js";

export class TotalRefundQuery {
  constructor(
    readonly purchaseId: string,
    readonly ticketIds: readonly string[],
    readonly staffUserId: string,
  ) {}
}

/**
 * **Ce que des billets cochés rendraient**, avant de valider : la somme de
 * leurs prix payés, ceux que la décision accepterait seulement
 * (`refundBlockOf`). Un billet qui ne se rend plus, ou d'une autre commande,
 * ne compte pas ; le geste, lui, le refuse. L'écran lit ce montant, il ne somme rien.
 */
@QueryHandler(TotalRefundQuery)
export class TotalRefundHandler implements IQueryHandler<
  TotalRefundQuery,
  FolieEventRefundTotalView
> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly purchases: PurchaseReader,
    private readonly purchaseTickets: PurchaseTicketsReader,
  ) {}

  /** @throws {TeamPurchaseNotFoundError} la commande n'existe pas, ou est hors du mur. */
  async execute({
    purchaseId,
    ticketIds,
    staffUserId,
  }: TotalRefundQuery): Promise<FolieEventRefundTotalView> {
    const scope = await this.desk.scopeOf(staffUserId);
    const purchase = await this.purchases.byId(purchaseId);
    if (purchase === null || !scope.legalEntityIds.includes(purchase.legalEntityId)) {
      throw new TeamPurchaseNotFoundError();
    }
    const asked = new Set(ticketIds);
    const { tickets, refunded } = await this.purchaseTickets.ofPurchase(
      purchaseId,
      purchase.legalEntityId,
    );
    const rendered = tickets
      .map((ticket) => purchasedTicketOf(ticket, refunded))
      .filter((ticket) => asked.has(ticket.id) && refundBlockOf(ticket) === null);
    return { amountCents: rendered.reduce((total, { priceCents }) => total + priceCents, 0) };
  }
}
