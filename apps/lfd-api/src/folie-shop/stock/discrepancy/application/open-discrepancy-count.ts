import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { CountOpener } from "../../count/application/count-opener.js";
import { COUNT_TIMEOUT_MS } from "../../count/application/count-support.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { NoOpenDiscrepancyError } from "../domain/errors/discrepancy-errors.js";
import { StockDiscrepancyRepository } from "../domain/ports/stock-discrepancy.repository.js";

export interface DiscrepancyCountPayload {
  readonly locationId: string;
  /** `null` : tous les articles en écart de la boutique. */
  readonly skus: readonly string[] | null;
}

export class OpenDiscrepancyCountCommand {
  constructor(
    readonly payload: DiscrepancyCountPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Ouvre l'inventaire des articles en écart d'une boutique (`plan-stock.md`,
 * § 8), et rend son identifiant. Validé, il fermera ces écarts.
 *
 * @sans-journal l'ouverture de l'inventaire s'inscrit elle-même au journal
 * (`folie_shop_stock_count.opened`).
 */
@CommandHandler(OpenDiscrepancyCountCommand)
export class OpenDiscrepancyCountHandler implements ICommandHandler<
  OpenDiscrepancyCountCommand,
  string
> {
  constructor(
    private readonly discrepancies: StockDiscrepancyRepository,
    private readonly locations: StockLocationRepository,
    private readonly opener: CountOpener,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ payload, staffUserId, intentKey }: OpenDiscrepancyCountCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.stock-discrepancy.count",
        subject: intentSubject("folie-shop-stock-discrepancy", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(
          async () => {
            const id = await this.open(payload, staffUserId);
            await seal(id);
            return id;
          },
          { timeoutMs: COUNT_TIMEOUT_MS },
        ),
    );
  }

  private async open({ locationId, skus }: DiscrepancyCountPayload, by: string): Promise<string> {
    const waiting = await this.discrepancies.openAt(locationId, skus ?? undefined);
    if (waiting.length === 0) {
      const location = await requireLocation(this.locations, locationId);
      throw new NoOpenDiscrepancyError(location.name);
    }
    return this.opener.open(
      { locationId, scope: { kind: "items", skus: waiting.map(({ sku }) => sku) } },
      by,
    );
  }
}
