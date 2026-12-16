import { Injectable } from "@nestjs/common";

import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { StockValue } from "../../ledger/domain/entities/stock-value.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { requireLocation } from "../../location/application/location-support.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { saveDiscrepancy } from "../../discrepancy/application/discrepancy-support.js";
import { DISCREPANCY_FACTS } from "../../discrepancy/domain/discrepancy-facts.js";
import { StockDiscrepancyRepository } from "../../discrepancy/domain/ports/stock-discrepancy.repository.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import { StockBell } from "../../shared/application/stock-bell.js";
import { ShelfReader } from "../../shelf/domain/ports/shelf-reader.js";
import type { ShelfBook } from "../../shelf/domain/shelf-book.js";
import {
  SurplusReservations,
  type ForeseenSurplus,
  type ReleasedHolder,
} from "../../surplus/application/surplus-reservations.js";
import { deltasOf } from "../../surplus/domain/reservation-surplus.js";
import { CountCoverage } from "../domain/entities/count-coverage.js";
import type { StockCount } from "../domain/entities/stock-count.js";
import { CountFollowUp } from "../../cycle-count/application/count-follow-up.js";
import { COUNT_SOURCE_TYPE, countAdjustments } from "../domain/services/count-posting.js";

/** Le stock tel qu'il est une fois tout verrouillé : plus rien n'y bouge. */
export interface SettledStock {
  readonly book: ShelfBook;
  readonly values: ReadonlyMap<string, StockValue>;
  readonly foreseen: ForeseenSurplus;
}

/**
 * **Ce qu'un inventaire validé écrit** (`plan-stock.md`, § 5.3, § 5.8) : les
 * promesses que le compté ne couvre plus, ses ajustements au registre, les
 * écarts de vente qu'il ferme, et ce qu'en retient l'inventaire tournant. Commun à la fin sous le seuil et à
 * l'approbation, qui écrivent la même chose.
 */
@Injectable()
export class CountSettlement {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly shelves: ShelfReader,
    private readonly surplus: SurplusReservations,
    private readonly values: StockValues,
    private readonly postings: StockPostings,
    private readonly discrepancies: StockDiscrepancyRepository,
    private readonly bell: StockBell,
    private readonly journal: Journal,
    private readonly clock: Clock,
    private readonly followUp: CountFollowUp,
  ) {}

  /**
   * Verrouille ce que l'inventaire peut changer — les transferts, puis la
   * valeur des articles —, et relit les étagères derrière ces verrous.
   */
  async lock(count: StockCount): Promise<SettledStock> {
    const stake = count.skusAtStake;
    const before = await this.shelves.at(count.locationId, [...stake]);
    const foreseen = await this.surplus.foresee(before.keysOf(stake));
    const waiting = await this.discrepancies.openAt(count.locationId);
    const doubted = await this.followUp.skusInDoubt(count.locationId);
    const skus = [...stake, ...foreseen.itemRefs, ...waiting.map(({ sku }) => sku), ...doubted];
    const values = await this.values.lockMany([...new Set(skus)].sort(compareCodes));
    return { book: await this.shelves.at(count.locationId), values, foreseen };
  }

  /** Écrit un inventaire que l'agrégat vient de valider ; rend les promesses relâchées. */
  async apply(
    count: StockCount,
    { book, foreseen }: SettledStock,
  ): Promise<readonly ReleasedHolder[]> {
    const lines = countAdjustments(count.locationId, count.gaps, book);
    const released = await this.surplus.cover(deltasOf(lines), foreseen);
    count.noteReleased(released.map(({ name }) => name));
    if (lines.length > 0) {
      await this.postings.post({ type: COUNT_SOURCE_TYPE, id: count.id }, lines);
    }
    const location = await requireLocation(this.locations, count.locationId);
    const bins = location.bins.filter((bin) => bin.status === "active").map((bin) => bin.id);
    const coverage = new CountCoverage(count.toPersistence(), bins, book);
    await this.closeDiscrepancies(count, location, coverage);
    await this.followUp.follow(count, location, coverage);
    this.bell.promiseReleased(
      {
        id: count.id,
        cause: `l'inventaire ${count.reference}`,
        link: `/folie-shop/stock/inventaires/${count.id}`,
      },
      released,
    );
    return released;
  }

  private async closeDiscrepancies(
    count: StockCount,
    location: StockLocation,
    coverage: CountCoverage,
  ): Promise<void> {
    for (const discrepancy of await this.discrepancies.openAt(count.locationId)) {
      if (coverage.covers(discrepancy.sku, discrepancy.lastRaisedAt)) {
        discrepancy.close(count.id, this.clock.now());
        await saveDiscrepancy(
          { discrepancies: this.discrepancies, journal: this.journal },
          discrepancy,
          DISCREPANCY_FACTS.closed,
          { location: location.name, countId: count.id, countReference: count.reference },
        );
      }
    }
  }
}
