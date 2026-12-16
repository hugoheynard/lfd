import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { OrderLineToReserve } from "../../channels/online-sale.desk.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { SourceNotOpenError } from "../../fulfillment/domain/errors/source-errors.js";
import {
  SellingSourcesReader,
  type SellingSource,
} from "../../fulfillment/domain/ports/selling-sources.reader.js";
import { NO_LOT } from "../../ledger/domain/stock-item-ref.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import type { StockReservationKey } from "../../reservation/domain/ports/reserved-stock.js";
import { OrderLineReservations } from "../domain/ports/order-line-reservations.js";
import { OrderLinePromises } from "./order-line-promises.js";

export class ReserveOrderLinesCommand {
  constructor(
    readonly lines: readonly OrderLineToReserve[],
    /** `null` : la réservation ne s'échoit pas. */
    readonly expiresAt: Date | null,
  ) {}
}

/**
 * **Réserver des lignes de commande** (`plan-stock.md`, § 5.4, § 7.4), tout ou
 * rien. Le stock de sécurité d'une boutique se teste à la pose, sous le verrou
 * du solde, jamais à une lecture faite avant.
 *
 * @sans-journal la réservation EST sa trace : datée à la pose et à sa fin,
 * jamais supprimée ni réécrite.
 */
@CommandHandler(ReserveOrderLinesCommand)
export class ReserveOrderLinesHandler implements ICommandHandler<ReserveOrderLinesCommand, void> {
  constructor(
    private readonly promises: OrderLinePromises,
    private readonly sources: SellingSourcesReader,
    private readonly locations: StockLocationRepository,
    private readonly reservations: OrderLineReservations,
    private readonly kits: VirtualKitsReader,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ lines, expiresAt }: ReserveOrderLinesCommand): Promise<void> {
    await this.uow.run(async () => {
      await this.promises.claim(
        lines.map(({ orderLineRef }) => orderLineRef),
        { balances: () => this.balancesOf(lines), quotas: [] },
      );
      const open = await this.sources.open();
      for (const line of lines) {
        await this.assertServes(
          open.find(({ id }) => id === line.sourceId),
          line,
        );
      }
      await this.reservations.place(lines, expiresAt);
    });
  }

  /** Les soldes que ces lignes vont prendre, kits virtuels développés. */
  private async balancesOf(
    lines: readonly OrderLineToReserve[],
  ): Promise<readonly StockReservationKey[]> {
    const kits = await this.kits.among([...new Set(lines.map(({ sku }) => sku))]);
    return lines.flatMap(({ sourceId: locationId, sku }) =>
      (kits.get(sku)?.map((component) => component.sku) ?? [sku]).map((itemRef) => ({
        ...{ locationId, itemRef, lotRef: NO_LOT },
      })),
    );
  }

  private async assertServes(
    source: SellingSource | undefined,
    { sourceId, delivery }: OrderLineToReserve,
  ): Promise<void> {
    if (source?.[delivery] !== true) {
      throw new SourceNotOpenError(
        (await requireLocation(this.locations, sourceId)).name,
        delivery,
      );
    }
  }
}
