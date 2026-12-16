import { Injectable } from "@nestjs/common";

import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { CountCoverage } from "../../count/domain/entities/count-coverage.js";
import type { StockCount } from "../../count/domain/entities/stock-count.js";
import { StockDoubtRepository } from "../../doubt/domain/ports/stock-doubt.repository.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import {
  STOCK_GESTURE_FACTS,
  STOCK_LOCATION_SUBJECT,
} from "../../shared/domain/stock-gesture-facts.js";
import { LastCounts } from "../domain/ports/last-counts.js";

/**
 * **Ce qu'un inventaire validé apprend à l'inventaire tournant**
 * (`plan-stock.md`, § 10.4) : quels articles il a cherchés partout, et quand,
 * et quels doutes il lève.
 */
@Injectable()
export class CountFollowUp {
  constructor(
    private readonly lastCounts: LastCounts,
    private readonly doubts: StockDoubtRepository,
    private readonly journal: Journal,
    private readonly clock: Clock,
  ) {}

  /** Les articles en doute, à verrouiller avant de valider : un signal ne s'y perd pas. */
  async skusInDoubt(locationId: string): Promise<readonly string[]> {
    return (await this.doubts.openAt(locationId)).map(({ sku }) => sku);
  }

  /** À appeler dans la transaction de la validation. */
  async follow(count: StockCount, location: StockLocation, coverage: CountCoverage): Promise<void> {
    await this.lastCounts.record(count.locationId, count.id, coverage.counted());
    for (const doubt of await this.doubts.openAt(count.locationId)) {
      if (!coverage.covers(doubt.sku, doubt.lastRaisedAt)) {
        continue;
      }
      doubt.settle(count.id, this.clock.now());
      await this.doubts.save(doubt);
      await this.journal.append({
        type: STOCK_GESTURE_FACTS.doubtSettled,
        subjectType: STOCK_LOCATION_SUBJECT,
        subjectId: location.id,
        payload: {
          subjectLabel: location.name,
          sku: doubt.sku,
          countId: count.id,
          countReference: count.reference,
        },
      });
    }
  }
}
