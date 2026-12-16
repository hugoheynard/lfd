import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PreorderBook } from "../domain/ports/preorder-book.js";
import { PreorderReader } from "../domain/ports/preorder.reader.js";
import { PreorderReleases } from "./preorder-releases.js";

/** Au plus autant de contingents par passage : le suivant reprend le reste. */
const SWEEP_BATCH = 200;

export class SweepExpiredPreordersCommand {}

/**
 * **Le balayage des précommandes échues**, dans le passage de celui des
 * réservations : contingent par contingent, chacun dans sa transaction.
 * Rejoué, il ne trouve que ce qui attend encore.
 *
 * @returns combien de précommandes ce passage a fait expirer.
 *
 * @sans-journal la précommande EST sa trace : son état et l'instant de sa fin
 * restent écrits.
 */
@CommandHandler(SweepExpiredPreordersCommand)
export class SweepExpiredPreordersHandler implements ICommandHandler<
  SweepExpiredPreordersCommand,
  number
> {
  constructor(
    private readonly preorders: PreorderReader,
    private readonly book: PreorderBook,
    private readonly releases: PreorderReleases,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<number> {
    let expired = 0;
    for (const { locationId, sku } of await this.preorders.due(this.clock.now(), SWEEP_BATCH)) {
      expired += await this.uow.run(async () => {
        const quota = await this.book.hold(locationId, sku);
        if (quota === null) {
          return 0;
        }
        const settled = await this.releases.settleDue(quota);
        await this.book.save(quota);
        return settled.expired;
      });
    }
    return expired;
  }
}
