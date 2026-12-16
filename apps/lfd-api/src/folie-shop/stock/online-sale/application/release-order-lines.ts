import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { PreorderReleases } from "../../preorder/application/preorder-releases.js";
import { PreorderBook } from "../../preorder/domain/ports/preorder-book.js";
import { byReservationLockOrder } from "../../reservation/application/reservation-support.js";
import type { StockReservation } from "../../reservation/domain/entities/stock-reservation.js";
import { StockReservationRepository } from "../../reservation/domain/ports/stock-reservation.repository.js";
import { StockGestureLock } from "../../shared/domain/ports/stock-gesture-lock.js";
import { orderLineGesture, orderLineHolder } from "../domain/order-line.js";

export class ReleaseOrderLinesCommand {
  constructor(readonly orderLineRefs: readonly string[]) {}
}

/**
 * **Rendre ce que des lignes tiennent** : panier abandonné, commande annulée
 * avant son départ. Quand la relâche rend la main, plus rien n'est promis pour
 * elles. Rejouée, elle ne rend que ce qui est encore vivant.
 *
 * Trois gestes peuvent faire naître une réservation pendant ce temps, et chacun
 * s'exclut par un verrou : une pose, par celui de la ligne ; un réacheminement et
 * une réception qui sert une précommande, par celui de la valeur de l'article.
 * L'ordre est celui de tout le stock : les lignes, la valeur dans l'ordre des
 * SKU, les réservations et leurs soldes, les contingents. Les lignes se rendent
 * donc toutes ensemble : une par une, deux annulations croiseraient leurs articles.
 *
 * @sans-journal la réservation et la précommande SONT leur trace : datées à la
 * pose et à leur fin, jamais réécrites.
 */
@CommandHandler(ReleaseOrderLinesCommand)
export class ReleaseOrderLinesHandler implements ICommandHandler<ReleaseOrderLinesCommand, void> {
  constructor(
    private readonly lock: StockGestureLock,
    private readonly values: StockValues,
    private readonly reservations: StockReservationRepository,
    private readonly book: PreorderBook,
    private readonly preorders: PreorderReleases,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ orderLineRefs }: ReleaseOrderLinesCommand): Promise<void> {
    const refs = [...new Set(orderLineRefs)].sort(compareCodes);
    await this.uow.run(async () => {
      for (const ref of refs) {
        await this.lock.hold(orderLineGesture(ref));
      }
      let skus = await this.promisedSkus(refs);
      while (skus.length > 0) {
        await this.values.lockMany(skus);
        // Relues sous le verrou : un réacheminement a pu les poser ailleurs.
        await this.releaseReservations(await this.heldBy(refs));
        await this.preorders.releaseLines(refs);
        skus = await this.promisedSkus(refs);
      }
    });
  }

  /**
   * Les articles encore promis à ces lignes, dans l'ordre des verrous. Les
   * précommandes se lisent AVANT les réservations : une réception qui en sert
   * une entre les deux lectures se voit alors dans la seconde.
   */
  private async promisedSkus(refs: readonly string[]): Promise<readonly string[]> {
    const skus = new Set<string>();
    for (const ref of refs) {
      const waiting = await this.book.waitingFor(ref);
      if (waiting !== null) {
        skus.add(waiting.sku);
      }
    }
    for (const { itemRef } of await this.heldBy(refs)) {
      skus.add(itemRef);
    }
    return [...skus].sort(compareCodes);
  }

  private async heldBy(refs: readonly string[]): Promise<readonly StockReservation[]> {
    const held: StockReservation[] = [];
    for (const ref of refs) {
      held.push(...(await this.reservations.liveOf(orderLineHolder(ref))));
    }
    return held.sort(byReservationLockOrder);
  }

  private async releaseReservations(held: readonly StockReservation[]): Promise<void> {
    const now = this.clock.now();
    for (const reservation of held) {
      reservation.release(now);
      await this.reservations.settle(reservation);
    }
  }
}
