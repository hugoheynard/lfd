import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { refuseVirtualKits } from "../../kit/application/virtual-kit-guard.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import {
  STOCK_GESTURE_FACTS,
  STOCK_LOCATION_SUBJECT,
} from "../../shared/domain/stock-gesture-facts.js";
import { assertPointOfSale, ReplenishmentRule } from "../domain/entities/replenishment-rule.js";
import { DuplicateReplenishmentSkuError } from "../domain/errors/replenishment-errors.js";
import { ReplenishmentRuleRepository } from "../domain/ports/replenishment-rule.repository.js";

export interface LevelsOfSku {
  readonly sku: string;
  readonly minimum: number;
  readonly target: number;
}

/**
 * Pose un lot de seuils à un point de vente, en entier ou pas du tout, et
 * inscrit ceux qui changent. Hors d'un handler : les poser SKU par SKU et les
 * poser pour un produit écrivent la même chose.
 */
@Injectable()
export class ReplenishmentRuleBook {
  constructor(
    private readonly rules: ReplenishmentRuleRepository,
    private readonly locations: StockLocationRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly kits: VirtualKitsReader,
  ) {}

  /**
   * @throws {NotAPointOfSaleError | InvalidReplenishmentLevelsError | DuplicateReplenishmentSkuError}
   * @throws {VirtualKitNotStockedError} un kit virtuel n'a pas de seuil.
   */
  async set(locationId: string, lines: readonly LevelsOfSku[]): Promise<void> {
    assertOnce(lines);
    await this.uow.run(async () => {
      const location = await requireLocation(this.locations, locationId);
      assertPointOfSale(location);
      await refuseVirtualKits(
        this.kits,
        lines.map(({ sku }) => sku),
        "replenished",
      );
      const known = await this.rules.loadMany(
        locationId,
        lines.map(({ sku }) => sku),
      );
      const changed = lines.flatMap((line) => {
        const rule = known.get(line.sku);
        if (rule === undefined) {
          return [ReplenishmentRule.set(location, line.sku, line)];
        }
        return rule.change(location, line) ? [rule] : [];
      });
      if (changed.length === 0) {
        return;
      }
      await this.rules.saveMany(changed);
      await this.journal.append({
        type: STOCK_GESTURE_FACTS.replenishmentSet,
        subjectType: STOCK_LOCATION_SUBJECT,
        subjectId: location.id,
        payload: {
          subjectLabel: location.name,
          lines: changed
            .map((rule) => rule.toPersistence())
            .map(({ sku, minimum, target }) => ({
              sku,
              minimumPieces: minimum,
              targetPieces: target,
            })),
        },
      });
    });
  }
}

function assertOnce(lines: readonly LevelsOfSku[]): void {
  const seen = new Set<string>();
  for (const { sku } of lines) {
    if (seen.has(sku)) {
      throw new DuplicateReplenishmentSkuError(sku);
    }
    seen.add(sku);
  }
}
