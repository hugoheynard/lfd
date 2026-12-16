import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PreorderReleases } from "../../preorder/application/preorder-releases.js";
import { byReservationLockOrder } from "../../reservation/application/reservation-support.js";
import type { StockReservation } from "../../reservation/domain/entities/stock-reservation.js";
import { StockReservationRepository } from "../../reservation/domain/ports/stock-reservation.repository.js";
import { orderLineHolder } from "../domain/order-line.js";

export class ReleaseOrderLinesCommand {
  constructor(readonly orderLineRefs: readonly string[]) {}
}

/**
 * **Rendre ce que des lignes tiennent** : panier abandonné, commande annulée
 * avant son départ. Toutes leurs réservations ensemble, dans l'ordre des verrous
 * du stock, puis leurs précommandes : ligne par ligne, deux annulations
 * croiseraient leurs articles. Rejoué, il ne rend que ce qui est encore vivant.
 *
 * @sans-journal la réservation et la précommande SONT leur trace : datées à la
 * pose et à leur fin, jamais réécrites.
 */
@CommandHandler(ReleaseOrderLinesCommand)
export class ReleaseOrderLinesHandler implements ICommandHandler<ReleaseOrderLinesCommand, void> {
  constructor(
    private readonly reservations: StockReservationRepository,
    private readonly preorders: PreorderReleases,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ orderLineRefs }: ReleaseOrderLinesCommand): Promise<void> {
    const refs = [...new Set(orderLineRefs)];
    await this.uow.run(async () => {
      const now = this.clock.now();
      const held: StockReservation[] = [];
      for (const ref of refs) {
        held.push(...(await this.reservations.liveOf(orderLineHolder(ref))));
      }
      for (const reservation of held.sort(byReservationLockOrder)) {
        reservation.release(now);
        await this.reservations.settle(reservation);
      }
      await this.preorders.releaseLines(refs);
    });
  }
}
