import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { PreorderToPlace } from "../../channels/preorder.desk.js";
import { OrderLinePromises } from "../../online-sale/application/order-line-promises.js";
import { Preorder } from "../domain/entities/preorder.js";
import { PreorderUnavailableError } from "../domain/errors/preorder-errors.js";
import { PreorderBook } from "../domain/ports/preorder-book.js";
import { PreorderReleases } from "./preorder-releases.js";

export class PlacePreorderCommand {
  constructor(
    readonly preorder: PreorderToPlace,
    readonly expiresAt: Date | null,
  ) {}
}

/**
 * **Précommander** sur un contingent ouvert (`plan-stock.md`, § 7.2). Les
 * précommandes échues du même article rendent leur place d'abord. Deux
 * précommandes sur la dernière place se rangent sur le verrou du contingent :
 * la seconde reçoit « il n'en reste plus ».
 *
 * @throws {OrderLineAlreadyPromisedError | PreorderUnavailableError}
 *
 * @sans-journal la précommande EST sa trace : datée à la pose et à sa fin,
 * jamais supprimée ni réécrite (un déclencheur le tient).
 */
@CommandHandler(PlacePreorderCommand)
export class PlacePreorderHandler implements ICommandHandler<PlacePreorderCommand, void> {
  constructor(
    private readonly promises: OrderLinePromises,
    private readonly book: PreorderBook,
    private readonly releases: PreorderReleases,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute({ preorder: asked, expiresAt }: PlacePreorderCommand): Promise<void> {
    const { orderLineRef, sourceId: locationId, sku, quantity } = asked;
    await this.uow.run(async () => {
      await this.promises.claim([orderLineRef], {
        balances: () => Promise.resolve([]),
        quotas: [{ locationId, sku }],
      });
      const preorder = Preorder.place(
        { id: this.ids.next(), orderLineRef, locationId, sku, quantity, expiresAt },
        this.clock.now(),
      );
      const quota = await this.book.hold(locationId, sku);
      if (quota === null) {
        throw new PreorderUnavailableError(sku, 0);
      }
      await this.releases.settleDue(quota);
      quota.promise(quantity);
      await this.book.save(quota);
      await this.book.add(preorder);
    });
  }
}
