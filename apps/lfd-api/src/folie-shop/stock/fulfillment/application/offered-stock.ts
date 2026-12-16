import { Injectable } from "@nestjs/common";

import { HeldStockReader } from "../../availability/domain/ports/held-stock.reader.js";
import {
  AvailableStockReader,
  type AvailableStock,
} from "../../channels/available-stock.reader.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { kitsAvailable } from "../../kit/domain/services/virtual-kits.js";
import { PreorderReader } from "../../preorder/domain/ports/preorder.reader.js";
import { SellingSourcesReader } from "../domain/ports/selling-sources.reader.js";

/**
 * **Ce que chaque source offre à la vente en ligne** : la lecture publiée, sur
 * les soldes, les réglages des boutiques, les recettes et les contingents. Le
 * stock de sécurité se retire d'abord à chaque article ; un kit virtuel se
 * compte ensuite sur ce que ses composants offrent.
 */
@Injectable()
export class OfferedStock extends AvailableStockReader {
  constructor(
    private readonly sources: SellingSourcesReader,
    private readonly held: HeldStockReader,
    private readonly kits: VirtualKitsReader,
    private readonly preorders: PreorderReader,
  ) {
    super();
  }

  async availableOf(
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, readonly AvailableStock[]>> {
    const asked = [...new Set(skus)];
    const kits = await this.kits.among(asked);
    const components = [...kits.values()].flat().map(({ sku }) => sku);
    const [sources, held, places] = await Promise.all([
      this.sources.open(),
      this.held.of([...new Set([...asked, ...components])]),
      this.preorders.placesLeft(asked),
    ]);
    return new Map(
      asked.map((sku) => [
        sku,
        sources.map(({ safetyStock, ...source }) => {
          const offered = (item: string): number => {
            const stock = held.get(item)?.find(({ locationId }) => locationId === source.id);
            return Math.max((stock?.available ?? 0) - safetyStock, 0);
          };
          const kit = kits.get(sku);
          return {
            source,
            available: kit === undefined ? offered(sku) : kitsAvailable(kit, offered),
            preorderable:
              kit === undefined
                ? (places.find((place) => place.locationId === source.id && place.sku === sku)
                    ?.left ?? null)
                : null,
          };
        }),
      ]),
    );
  }
}
