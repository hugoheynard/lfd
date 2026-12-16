import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { saveDiscrepancy } from "../../discrepancy/application/discrepancy-support.js";
import { DISCREPANCY_FACTS } from "../../discrepancy/domain/discrepancy-facts.js";
import { StockDiscrepancy } from "../../discrepancy/domain/entities/stock-discrepancy.js";
import { StockDiscrepancyRepository } from "../../discrepancy/domain/ports/stock-discrepancy.repository.js";
import type { ShopSales } from "../domain/entities/shop-sales.js";

/**
 * **Les ventes que le stock ne savait pas servir** (`plan-stock.md`, § 8) :
 * chaque article en manque ouvre un écart, ou augmente celui qui l'attend
 * déjà ; pour un kit virtuel, l'écart est sur le composant. À appeler sous le verrou de la valeur de ces articles, qui range deux
 * lots simultanés l'un derrière l'autre.
 */
@Injectable()
export class SalesDiscrepancies {
  constructor(
    private readonly discrepancies: StockDiscrepancyRepository,
    private readonly journal: Journal,
    private readonly ids: IdGenerator,
  ) {}

  async raise(sales: ShopSales, shopName: string): Promise<void> {
    const short = sales.stockPieces.filter((pieces) => pieces.missing > 0);
    if (short.length === 0) {
      return;
    }
    const { id: shopSalesId, locationId, recordedAt: at } = sales.toPersistence();
    const open = await this.discrepancies.openAt(
      locationId,
      short.map((line) => line.sku),
    );
    for (const { sku, missing } of short) {
      const origin = { shopSalesId, pieces: missing, at };
      const waiting = open.find((discrepancy) => discrepancy.sku === sku);
      waiting?.increase(origin);
      const discrepancy =
        waiting ?? StockDiscrepancy.open({ id: this.ids.next(), locationId, sku }, origin);
      await saveDiscrepancy(
        { discrepancies: this.discrepancies, journal: this.journal },
        discrepancy,
        waiting === undefined ? DISCREPANCY_FACTS.opened : DISCREPANCY_FACTS.increased,
        { location: shopName, shopSalesId, missingPieces: missing },
      );
    }
  }
}
