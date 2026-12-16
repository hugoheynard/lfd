import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { SellableVariantsReader } from "../../../catalogue/channels/index.js";
import { IncomingSupplyReader } from "../../../purchasing/channels/index.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { refuseVirtualKits } from "../../kit/application/virtual-kit-guard.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import {
  keepLocations,
  keptAt,
  requireLocation,
} from "../../location/application/location-support.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { PreorderQuota, type IncomingRoof } from "../domain/entities/preorder-quota.js";
import {
  PreorderPlaceError,
  PreorderSkuUnavailableError,
} from "../domain/errors/preorder-errors.js";
import { PreorderBook } from "../domain/ports/preorder-book.js";
import { PreorderReader } from "../domain/ports/preorder.reader.js";
import { PREORDER_FACTS } from "../domain/preorder-facts.js";
import { OverpromisedPreorders } from "./overpromised-preorders.js";
import { PreorderReleases } from "./preorder-releases.js";
import { inscribeCap } from "./preorder-support.js";

export class SetPreorderCapCommand {
  constructor(
    readonly locationId: string,
    readonly sku: string,
    readonly cap: number,
  ) {}
}

/**
 * **Ouvrir, relever ou baisser un contingent** de précommande (`plan-stock.md`,
 * § 7.2), dans la limite de ce qui arrive à l'entrepôt de l'en-ligne.
 *
 * L'en-ligne est gardé en l'état : il ne s'archive pas pendant qu'on y ouvre un
 * contingent. La valeur de l'article se verrouille avant le contingent : une réception la tient jusqu'à
 * sa validation, donc l'à venir se lit avant elle ou après elle, jamais pendant.
 * Les achats, eux, ne la prennent pas : l'à venir se confronte une seconde fois
 * après la validation, et ce qui a fondu entre-temps se signale.
 *
 * @throws {PreorderPlaceError | VirtualKitNotStockedError | PreorderSkuUnavailableError}
 * @throws {PreorderCapExceedsIncomingError | PreorderCapBelowReservedError}
 */
@CommandHandler(SetPreorderCapCommand)
export class SetPreorderCapHandler implements ICommandHandler<SetPreorderCapCommand, void> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly kits: VirtualKitsReader,
    private readonly catalogue: SellableVariantsReader,
    private readonly supply: IncomingSupplyReader,
    private readonly values: StockValues,
    private readonly book: PreorderBook,
    private readonly preorders: PreorderReader,
    private readonly releases: PreorderReleases,
    private readonly overpromised: OverpromisedPreorders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ locationId, sku, cap }: SetPreorderCapCommand): Promise<void> {
    await this.uow.run(async () => {
      const online = keptAt(await keepLocations(this.locations, [locationId]), locationId);
      if (online.kind !== "online" || online.status !== "active") {
        throw new PreorderPlaceError(online.name);
      }
      await this.values.lockMany([sku]);
      await refuseVirtualKits(this.kits, [sku], "preordered");
      const held = await this.book.hold(locationId, sku);
      const quota = held ?? PreorderQuota.closed(locationId, sku);
      if (held !== null) {
        await this.releases.settleDue(quota);
      }
      if (
        cap > quota.cap &&
        (await this.catalogue.sellabilityOf([sku])).get(sku)?.active !== true
      ) {
        throw new PreorderSkuUnavailableError(sku);
      }
      const change = quota.setCap(cap, await this.roofOf(online, sku));
      await this.book.save(quota);
      if (change !== null) {
        const type = change.from === 0 ? PREORDER_FACTS.opened : PREORDER_FACTS.capChanged;
        await inscribeCap(this.journal, type, online, sku, change);
        this.overpromised.reviewAfterCommit([sku]);
      }
    });
  }

  private async roofOf(online: StockLocation, sku: string): Promise<IncomingRoof> {
    const warehouse = await requireLocation(this.locations, online.hostedInId ?? online.id);
    const incoming = (await this.supply.incomingOf([sku])).get(sku) ?? [];
    const open = await this.preorders.open([sku]);
    return {
      warehouse: warehouse.name,
      incoming: incoming
        .filter(({ warehouseId }) => warehouseId === warehouse.id)
        .reduce((sum, { pieces }) => sum + pieces, 0),
      otherCaps: open
        .filter((one) => one.warehouseId === warehouse.id && one.locationId !== online.id)
        .reduce((sum, one) => sum + one.cap, 0),
    };
  }
}
