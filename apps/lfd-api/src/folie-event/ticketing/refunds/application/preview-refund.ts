import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PurchaseReader } from "../../purchase/domain/ports/purchase.reader.js";
import { TeamPurchaseNotFoundError } from "../../purchase/domain/purchase-errors.js";
import type { PurchaseSnapshot } from "../../purchase/domain/purchase.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { ticketTextIn } from "../../tickets/domain/ticket-holder.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import { PurchaseRefundWishes } from "../domain/ports/purchase-refund-wishes.reader.js";
import { PurchaseTicketsReader } from "../domain/ports/purchase-tickets.reader.js";
import { WholePurchaseRefunds } from "../domain/ports/whole-purchase-refunds.reader.js";
import { refundBlockOf } from "../domain/refund-decision.js";
import { purchasedTicketOf } from "./purchase-refunds.js";
import type {
  FolieEventRefundPreviewTicketView,
  FolieEventRefundPreviewView,
} from "./refund.views.js";

export class PreviewRefundQuery {
  constructor(
    readonly purchaseId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **L'aperçu d'un remboursement** (`plan-e5.md`, § 6.2 et § 7) : ce que
 * l'équipe voit avant de valider — chaque billet, son prix payé, ce qui
 * l'empêcherait de se rendre, et le compte qui a encaissé. Le jugement est
 * celui de la décision (`refundBlockOf`) : l'aperçu ne promet rien que le
 * geste refuserait. Le mur est relu : une commande d'une société que la
 * personne ne gère pas répond comme une commande inconnue.
 */
@QueryHandler(PreviewRefundQuery)
export class PreviewRefundHandler implements IQueryHandler<
  PreviewRefundQuery,
  FolieEventRefundPreviewView
> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly purchases: PurchaseReader,
    private readonly purchaseTickets: PurchaseTicketsReader,
    private readonly wholeRefunds: WholePurchaseRefunds,
    private readonly wishes: PurchaseRefundWishes,
  ) {}

  /** @throws {TeamPurchaseNotFoundError} la commande n'existe pas, ou est hors du mur. */
  async execute({
    purchaseId,
    staffUserId,
  }: PreviewRefundQuery): Promise<FolieEventRefundPreviewView> {
    const scope = await this.desk.scopeOf(staffUserId);
    const purchase = await this.purchases.byId(purchaseId);
    if (purchase === null || !scope.legalEntityIds.includes(purchase.legalEntityId)) {
      throw new TeamPurchaseNotFoundError();
    }
    const { tickets, refunded } = await this.purchaseTickets.ofPurchase(
      purchaseId,
      purchase.legalEntityId,
    );
    const wished = await this.wishes.pendingTicketIds(purchaseId, purchase.legalEntityId);
    const wholeRefunded = await this.wholeRefunds.isWholePurchaseRefunded(purchaseId);
    return {
      purchaseId,
      state: purchase.state,
      buyerName: purchase.name,
      totalCents: purchase.totalCents,
      cardAccount: purchase.cardAccount,
      refundable: isRefundable(purchase, wholeRefunded),
      rendersRemainder: purchase.state === "paid_unfulfilled",
      tickets: tickets.map((ticket) => ticketView(ticket, refunded, wished)),
    };
  }
}

/** Les états que `RefundDecision.decide` accepte, sans décision sur toute la commande. */
function isRefundable(purchase: PurchaseSnapshot, wholeRefunded: boolean): boolean {
  return !wholeRefunded && (purchase.state === "paid" || purchase.state === "paid_unfulfilled");
}

function ticketView(
  ticket: Ticket,
  refunded: ReadonlySet<string>,
  wished: ReadonlySet<string>,
): FolieEventRefundPreviewTicketView {
  const judged = purchasedTicketOf(ticket, refunded);
  const { code, print } = ticket.snapshot();
  return {
    id: judged.id,
    code,
    ticketTypeName: ticketTextIn(print.ticketTypeName, "fr"),
    startsAt: print.startsAt.toISOString(),
    state: judged.state,
    priceCents: judged.priceCents,
    vatRatePercent: judged.vatRatePercent,
    block: refundBlockOf(judged),
    pendingWish: wished.has(judged.id),
  };
}
