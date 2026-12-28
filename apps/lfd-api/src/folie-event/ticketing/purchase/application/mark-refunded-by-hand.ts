import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { PurchaseReader } from "../domain/ports/purchase.reader.js";
import { RefundsDueReader } from "../domain/ports/refunds-due.reader.js";
import { TeamPurchaseNotFoundError } from "../domain/purchase-errors.js";
import { PurchaseLocks } from "./purchase-locks.js";
import { PurchaseRepository } from "../domain/ports/purchase.repository.js";

export class MarkRefundedByHandCommand {
  constructor(
    readonly purchaseId: string,
    readonly staffUserId: string,
  ) {}
}

const REFUNDED_BY_HAND = "folie_event_purchase.refunded_by_hand";

/**
 * **« Remboursé à la main »** (`plan-e4.md`, § 13, point 5) : l'équipe a rendu
 * l'argent dans le tableau de bord du prestataire, et le dit. La commande
 * passe `refunded_by_hand`, qui et quand, et sort de « À rembourser ». Aucun
 * rapprochement automatique avec le prestataire avant E5. Refait, le geste ne
 * fait rien ; une commande qui n'a rien à rendre est refusée.
 *
 * Sous le verrou de la commande, après l'événement en partage (`plan-e5.md`,
 * § 6.0), avec le fait au journal dans la même transaction.
 */
@CommandHandler(MarkRefundedByHandCommand)
export class MarkRefundedByHandHandler implements ICommandHandler<MarkRefundedByHandCommand, void> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly reader: PurchaseReader,
    private readonly locks: PurchaseLocks,
    private readonly refunds: RefundsDueReader,
    private readonly purchases: PurchaseRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TeamPurchaseNotFoundError} la commande n'existe pas, ou est hors du mur.
   * @throws {NothingToRefundError} rien n'est à rendre.
   * @throws {ValidTicketsRemainError} un billet payé est encore valide.
   */
  async execute({ purchaseId, staffUserId }: MarkRefundedByHandCommand): Promise<void> {
    const scope = await this.desk.scopeOf(staffUserId);
    const seen = await this.reader.byId(purchaseId);
    if (seen === null || !scope.legalEntityIds.includes(seen.legalEntityId)) {
      throw new TeamPurchaseNotFoundError();
    }
    const at = this.clock.now();
    await this.desk.write(async () => {
      const { purchase, event } = await this.locks.lock(purchaseId);
      const tickets = await this.refunds.ticketsOf(purchaseId, seen.legalEntityId);
      if (!purchase.refundByHand(staffUserId, at, tickets)) {
        return null;
      }
      await this.purchases.save(purchase);
      const { totalCents, eventId } = purchase.snapshot();
      return {
        type: REFUNDED_BY_HAND,
        subjectType: "folie_event_purchase",
        subjectId: purchaseId,
        subjectLabel: event.number,
        legalEntityId: seen.legalEntityId,
        details: { eventId, totalCents },
      };
    });
  }
}
