import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SellableVariantsReader } from "../../../catalogue/channels/index.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { refuseVirtualKits } from "../../kit/application/virtual-kit-guard.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { StockDocumentNumbering } from "../../numbering/domain/ports/stock-document-numbering.js";
import { stockDocumentReference } from "../../numbering/domain/stock-document-reference.js";
import { ShelfReader } from "../../shelf/domain/ports/shelf-reader.js";
import type { ShelfBook } from "../../shelf/domain/shelf-book.js";
import { COUNT_FACTS } from "../domain/count-facts.js";
import type { CountScope } from "../domain/entities/count-state.js";
import { StockCount } from "../domain/entities/stock-count.js";
import { UnknownCountSkuError } from "../domain/errors/count-errors.js";
import { StockCountRepository } from "../domain/ports/stock-count.repository.js";
import { saveCount } from "./count-support.js";

export interface OpenCountPayload {
  readonly locationId: string;
  readonly scope: CountScope;
}

/**
 * Ouvre un inventaire, et rend son identifiant (`plan-stock.md`, § 5.8). Rien
 * ne se bloque : le stock continue de bouger pendant qu'on compte.
 *
 * Hors du handler parce qu'un écart de vente l'ouvre aussi (§ 8).
 */
@Injectable()
export class CountOpener {
  constructor(
    private readonly counts: StockCountRepository,
    private readonly locations: StockLocationRepository,
    private readonly shelves: ShelfReader,
    private readonly variants: SellableVariantsReader,
    private readonly numbering: StockDocumentNumbering,
    private readonly journal: Journal,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly kits: VirtualKitsReader,
  ) {}

  /** À appeler dans une unité de travail. */
  async open({ locationId, scope }: OpenCountPayload, by: string): Promise<string> {
    const location = await requireLocation(this.locations, locationId);
    const host =
      location.hostedInId === null
        ? null
        : await requireLocation(this.locations, location.hostedInId);
    const book = await this.shelves.at(locationId);
    if (scope.kind === "items") {
      await this.assertKnown(scope.skus, book);
      await refuseVirtualKits(this.kits, scope.skus, "counted");
    }
    const at = this.clock.now();
    const year = Number(instantToLocal(at).day.slice(0, 4));
    const sequence = await this.numbering.next("count", year);
    const count = StockCount.open({
      id: this.ids.next(),
      reference: stockDocumentReference("count", year, sequence),
      location,
      hostName: host?.name ?? null,
      scope,
      book,
      by,
      at,
    });
    await saveCount({ counts: this.counts, journal: this.journal }, count, COUNT_FACTS.opened, {
      locationId: location.id,
      location: location.name,
      scope: count.scope.kind,
      lineCount: count.lines.length,
    });
    return count.id;
  }

  /** Un SKU de la liste est au catalogue ou sur une étagère : sinon c'est une faute de frappe. */
  private async assertKnown(skus: readonly string[], book: ShelfBook): Promise<void> {
    const held = new Set(book.shelves.map((shelf) => shelf.sku));
    const others = skus.filter((sku) => !held.has(sku));
    const sold = await this.variants.sellabilityOf(others);
    const unknown = others.filter((sku) => !sold.has(sku));
    if (unknown.length > 0) {
      throw new UnknownCountSkuError(unknown);
    }
  }
}
