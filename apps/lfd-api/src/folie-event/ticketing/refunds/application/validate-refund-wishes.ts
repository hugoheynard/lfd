import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { GuestDesk, type GuestFact } from "../../shared/application/guest-desk.js";
import { RefundWishRepository } from "../domain/ports/refund-wish.repository.js";
import type { RefundWish } from "../domain/refund-wish.js";
import {
  RefundWishesOfSeveralEventsError,
  RefundWishNotFoundError,
} from "../domain/refund-wish-errors.js";
import { RefundWishGranting, type WishesOfPurchase } from "./refund-wish-granting.js";

export class ValidateRefundWishesCommand {
  constructor(
    readonly wishIds: readonly string[],
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * **L'équipe valide les demandes de remboursement, en lot** (`plan-e5.md`,
 * § 12.2 q3, § 3 bis q6 et § 12.5), sous le droit `folie_event_refunds`.
 * Les demandes d'UN événement à la fois : son verrou est pris en partage une
 * fois, puis les commandes dans l'ordre de leur identifiant (§ 6.0) — deux
 * lots ne se croisent jamais.
 *
 * Tout le lot tient dans une transaction : un refus (`payment` qui ne peut
 * rendre ce montant, un billet qui change) défait tout, nommé, et rien ne
 * part. Une fois par intention : un double clic ne rembourse pas deux fois.
 */
@CommandHandler(ValidateRefundWishesCommand)
export class ValidateRefundWishesHandler implements ICommandHandler<
  ValidateRefundWishesCommand,
  void
> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly wishes: RefundWishRepository,
    private readonly granting: RefundWishGranting,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {RefundWishNotFoundError} une demande inconnue, ou hors du mur.
   * @throws {RefundWishesOfSeveralEventsError} des demandes de plusieurs événements.
   * @throws {CardRefundAmountExceedsRemainderError} `payment` refuse le montant.
   * @throws {RefundTicketsChangedError} un billet a changé pendant le geste.
   */
  execute(command: ValidateRefundWishesCommand): Promise<void> {
    const ids = [...new Set(command.wishIds)].sort();
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-event.refund-wishes.validate",
        subject: intentSubject("folie-event-refund-wishes", ids),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.validate(ids, command.staffUserId, seal),
    );
  }

  private async validate(
    ids: readonly string[],
    staffUserId: string,
    seal: (result: void) => Promise<void>,
  ): Promise<void> {
    const scope = await this.desk.scopeOf(staffUserId);
    const seen = await this.wishes.byIds(ids, scope.legalEntityIds);
    if (seen.length !== ids.length) {
      throw new RefundWishNotFoundError();
    }
    if (new Set(seen.map(({ eventId }) => eventId)).size > 1) {
      throw new RefundWishesOfSeveralEventsError();
    }
    const at = this.clock.now();
    await this.desk.writeAll(async () => {
      const facts: GuestFact[] = [];
      for (const group of byPurchase(seen)) {
        const fact = await this.granting.settle(group, staffUserId, at);
        if (fact !== null) {
          facts.push(fact);
        }
      }
      await seal();
      return facts;
    });
  }
}

/** Les demandes rangées par commande, les commandes dans l'ordre de leur identifiant. */
function byPurchase(wishes: readonly RefundWish[]): readonly WishesOfPurchase[] {
  const groups = new Map<string, string[]>();
  for (const wish of wishes) {
    groups.set(wish.purchaseId, [...(groups.get(wish.purchaseId) ?? []), wish.id]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([purchaseId, wishIds]) => ({ purchaseId, wishIds }));
}
