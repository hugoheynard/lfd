import type { PurchaseState } from "../../purchase/domain/purchase.js";
import type { TicketState } from "../../tickets/domain/ticket.js";
import type { RefundBlock } from "../domain/refund-blocks.js";
import type { RefundWishLapse } from "../domain/refund-wish.js";

/** Un billet de la commande dans l'aperçu : ce qu'il a payé, et s'il peut se rendre. */
export interface FolieEventRefundPreviewTicketView {
  readonly id: string;
  readonly code: string;
  readonly ticketTypeName: string;
  readonly startsAt: string;
  readonly state: TicketState;
  /** Le prix payé, remise comprise, tel qu'il se rendrait. */
  readonly priceCents: number;
  readonly vatRatePercent: number | null;
  /** `used` : entré ; `refunded` : déjà rendu ; `rescheduled` : reporté, le réémis se rend ; `null` : il se rend. */
  readonly block: RefundBlock;
  /** L'acheteur a demandé son remboursement, en attente de validation. */
  readonly pendingWish: boolean;
}

/**
 * **L'aperçu d'un remboursement** (`plan-e5.md`, § 6.2 et § 7) : avant de
 * valider, les billets, leur prix payé et le compte qui a encaissé — l'argent
 * revient par lui, même si l'événement en a changé depuis.
 */
export interface FolieEventRefundPreviewView {
  readonly purchaseId: string;
  readonly state: PurchaseState;
  readonly buyerName: string;
  readonly totalCents: number;
  readonly cardAccount: string;
  /** La commande accepte encore une décision de remboursement. */
  readonly refundable: boolean;
  /** Payée sans place : tout l'encaissé se rend, sans choisir de billet. */
  readonly rendersRemainder: boolean;
  readonly tickets: readonly FolieEventRefundPreviewTicketView[];
}

/** Une demande de remboursement en attente, telle que l'équipe la valide. */
export interface FolieEventRefundWishView {
  readonly id: string;
  readonly purchaseId: string;
  readonly buyerName: string;
  readonly ticketId: string;
  readonly ticketCode: string;
  readonly ticketTypeName: string;
  readonly startsAt: string;
  readonly priceCents: number;
  readonly requestedAt: string;
  /** Ce qui la ferait tomber si on la validait maintenant ; `null` : elle serait accordée. */
  readonly willLapse: RefundWishLapse | null;
}
