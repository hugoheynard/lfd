import { Injectable, Logger } from "@nestjs/common";

import { CardPayments } from "../../../../payment/channels/requests/index.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { EventLocks } from "../../../programme/channels/index.js";
import { funnelPassages } from "../../funnel/domain/funnel-step.js";
import { FunnelTally } from "../../funnel/domain/ports/funnel-tally.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { SelectionReader } from "../../selection/domain/ports/selection.reader.js";
import { SelectionRepository } from "../../selection/domain/ports/selection.repository.js";
import { seatReturnsOfHolds } from "../../selection/domain/released-seats.js";
import { PurchaseReader } from "../domain/ports/purchase.reader.js";
import { PurchaseRepository } from "../domain/ports/purchase.repository.js";

/** Ce qu'un passage a fait des paiements échus. */
export interface PaymentAbandonmentReport {
  /** Intention annulée, places rendues. */
  readonly abandoned: number;
  /** Intention déjà encaissée : le webhook a été rejoué, les billets sont nés. */
  readonly settled: number;
}

/**
 * **Les paiements engagés dont l'échéance est passée** (`plan-e4.md`, § 5.2 et
 * § 13, point 1). Une garde en cours de paiement ne se rend JAMAIS tant que
 * son intention peut aboutir :
 *
 * 1. `CardPayments.cancel` HORS transaction ;
 * 2. annulation confirmée (ou aucune intention rattachée) : une transaction
 *    courte rend les gardes, dans l'ordre unique des verrous — l'événement en
 *    partage, la commande, la sélection, la jauge, les gardes — et compte
 *    l'étape `expired` du parcours (§ 5.7) ;
 * 3. déjà encaissée : `settleFromProvider` rejoue le webhook, les billets
 *    naissent ;
 * 4. autre réponse (en cours, prestataire injoignable) : rien, le passage
 *    suivant réessaie.
 */
@Injectable()
export class PaymentAbandonment {
  private readonly logger = new Logger(PaymentAbandonment.name);

  constructor(
    private readonly selectionReader: SelectionReader,
    private readonly purchaseReader: PurchaseReader,
    private readonly cards: CardPayments,
    private readonly locks: EventLocks,
    private readonly purchases: PurchaseRepository,
    private readonly selections: SelectionRepository,
    private readonly stock: SeatStock,
    private readonly tally: FunnelTally,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async abandonAll(selectionIds: readonly string[], at: Date): Promise<PaymentAbandonmentReport> {
    let abandoned = 0;
    let settled = 0;
    for (const selectionId of selectionIds) {
      const outcome = await this.abandon(selectionId, at).catch((error: unknown) => {
        // Un prestataire injoignable n'arrête pas le passage : la suivante attend son tour.
        this.logger.error(`Sélection ${selectionId} : paiement échu non traité.`, error);
        return "kept" as const;
      });
      if (outcome === "abandoned") abandoned += 1;
      if (outcome === "settled") settled += 1;
    }
    return { abandoned, settled };
  }

  private async abandon(selectionId: string, at: Date): Promise<"abandoned" | "settled" | "kept"> {
    const purchase = await this.purchaseReader.ofSelection(selectionId);
    const paymentId = purchase?.cardPaymentId ?? null;
    if (paymentId !== null) {
      const cancellation = await this.cards.cancel(paymentId);
      if (cancellation.kind === "already_paid") {
        const outcome = await this.cards.settleFromProvider(paymentId);
        return outcome === "pending" || outcome === "closed" ? "kept" : "settled";
      }
      if (cancellation.kind !== "cancelled" && cancellation.kind !== "already_cancelled") {
        this.logger.warn(
          `Sélection ${selectionId} : l'intention ${paymentId} n'a pas pu être annulée (${cancellation.kind}) — réessai au prochain passage.`,
        );
        return "kept";
      }
    }
    return (await this.release(selectionId, at)) ? "abandoned" : "kept";
  }

  /** Les gardes rendues, si la commande n'a pas été payée entre-temps. */
  private async release(selectionId: string, at: Date): Promise<boolean> {
    const seen = await this.selectionReader.byId(selectionId);
    if (seen === null) {
      return false;
    }
    return this.unitOfWork.run(async () => {
      await this.locks.share(seen.eventId);
      const purchase = await this.purchaseLocked(selectionId);
      const selection = await this.selections.loadForUpdate(selectionId);
      if (purchase?.isSettled === true || selection === null) {
        return false;
      }
      const released = selection.abandonPayment(at);
      if (released === null) {
        return false;
      }
      for (const seats of seatReturnsOfHolds(seen.legalEntityId, released)) {
        await this.stock.giveBack(seats);
      }
      await this.selections.save(selection);
      await this.tally.count(
        funnelPassages(
          seen,
          released.map(({ sessionId }) => sessionId),
          "expired",
          at,
        ),
      );
      return true;
    });
  }

  private async purchaseLocked(selectionId: string) {
    const seen = await this.purchaseReader.ofSelection(selectionId);
    return seen === null ? null : this.purchases.loadForUpdate(seen.id);
  }
}
