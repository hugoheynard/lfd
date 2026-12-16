import { Injectable } from "@nestjs/common";

import { SellableVariantsReader } from "../../../catalogue/channels/index.js";
import { VirtualKitsReader } from "../../../stock/channels/index.js";
import type { SkuStanding } from "../domain/orderable-skus.js";
import { SkuStandingsReader } from "../domain/ports/sku-standings.reader.js";

/** Ce que le catalogue dit d'un SKU, et ce que le stock en dit. */
@Injectable()
export class CatalogueAndKitStandings extends SkuStandingsReader {
  constructor(
    private readonly catalogue: SellableVariantsReader,
    private readonly kits: VirtualKitsReader,
  ) {
    super();
  }

  async sellabilityOf(skus: readonly string[]): Promise<ReadonlyMap<string, SkuStanding>> {
    const [known, virtual] = await Promise.all([
      this.catalogue.sellabilityOf(skus),
      this.kits.among(skus),
    ]);
    return new Map(
      [...known].map(([sku, { active }]) => [sku, { active, virtualKit: virtual.has(sku) }]),
    );
  }
}
