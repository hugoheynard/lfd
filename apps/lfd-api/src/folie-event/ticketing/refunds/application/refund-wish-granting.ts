import { Injectable } from "@nestjs/common";

import { PurchaseLocks } from "../../purchase/application/purchase-locks.js";
import type { GuestFact } from "../../shared/application/guest-desk.js";
import { RefundWishRepository } from "../domain/ports/refund-wish.repository.js";
import { RefundWish, type RefundWishReason } from "../domain/refund-wish.js";
import { InvalidRefundWishError } from "../domain/refund-wish-errors.js";
import { PurchaseRefunds } from "./purchase-refunds.js";
import { refundFactOf } from "./refund-facts.js";
import { WishedTickets } from "./wished-tickets.js";

/** Une décision par motif, toujours dans cet ordre : deux lots écrivent pareil. */
const WISH_REASON_ORDER: readonly RefundWishReason[] = ["buyer_request", "rescheduled_refund"];

/** Les demandes d'une commande que l'équipe valide. */
export interface WishesOfPurchase {
  readonly purchaseId: string;
  readonly wishIds: readonly string[];
}

/**
 * **Trancher les demandes d'une commande** (`plan-e5.md`, § 12.5), dans la
 * transaction de la validation. Sous le verrou de la commande (événement en
 * partage, puis commande, § 6.0), chaque demande encore en attente est jugée
 * sur son billet : entré, reporté, déjà remboursé ou séance commencée, elle
 * tombe ; sinon, elle est accordée. Les billets accordés se rendent par UNE
 * décision de remboursement par motif — `buyer_request`, ou
 * `rescheduled_refund` pour une demande faite après un report —, le même
 * geste que l'équipe (`PurchaseRefunds`) : billets annulés, demande à
 * `payment`, décision.
 *
 * Une demande déjà tranchée par un autre lot est ignorée.
 */
@Injectable()
export class RefundWishGranting {
  constructor(
    private readonly locks: PurchaseLocks,
    private readonly wishes: RefundWishRepository,
    private readonly wished: WishedTickets,
    private readonly refunds: PurchaseRefunds,
  ) {}

  /** @returns les faits des remboursements ; vide : toutes les demandes sont tombées. */
  async settle(
    { purchaseId, wishIds }: WishesOfPurchase,
    staffUserId: string,
    at: Date,
  ): Promise<readonly GuestFact[]> {
    const { purchase } = await this.locks.lock(purchaseId);
    const pending = await this.wishes.pendingForUpdate(purchaseId, wishIds);
    const judged = await this.wished.of(purchase.snapshot());
    const granted: RefundWish[] = [];
    for (const wish of pending) {
      const found = judged.get(wish.ticketId);
      if (found === undefined) {
        throw new InvalidRefundWishError(
          `La demande ${wish.id} vise un billet qui n'est pas de sa commande.`,
        );
      }
      const verdict = RefundWish.verdictOf(found.ticket, found.startsAt, at);
      if (verdict === "grant") {
        granted.push(wish);
      } else {
        wish.lapse(verdict, staffUserId, at);
      }
    }
    const facts: GuestFact[] = [];
    for (const reason of WISH_REASON_ORDER) {
      const fact = await this.grant(
        purchaseId,
        granted.filter((wish) => wish.reason === reason),
        reason,
        { staffUserId, at },
      );
      if (fact !== null) {
        facts.push(fact);
      }
    }
    for (const wish of pending) {
      if (!(await this.wishes.save(wish))) {
        throw new InvalidRefundWishError(`La demande ${wish.id} a changé sous son verrou.`);
      }
    }
    return facts;
  }

  private async grant(
    purchaseId: string,
    granted: readonly RefundWish[],
    reason: RefundWishReason,
    { staffUserId, at }: { readonly staffUserId: string; readonly at: Date },
  ): Promise<GuestFact | null> {
    if (granted.length === 0) {
      return null;
    }
    const made = await this.refunds.refund({
      purchaseId,
      ticketIds: granted.map(({ ticketId }) => ticketId),
      staffUserId,
      at,
      reason,
    });
    for (const wish of granted) {
      wish.grant(made.decision.id, staffUserId, at);
    }
    return refundFactOf(made);
  }
}
