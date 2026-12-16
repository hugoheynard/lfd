import { Injectable } from "@nestjs/common";

import { StockOnHandReader, type StockOnHand } from "../../channels/stock-on-hand.reader.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { KitRecipeReader } from "../../kit/domain/ports/kit-recipe.reader.js";
import { kitsAvailable, type VirtualKitContents } from "../../kit/domain/services/virtual-kits.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { HeldStockReader } from "../domain/ports/held-stock.reader.js";
import { LocationStockReader } from "../domain/ports/location-stock.reader.js";

type HeldBySku = ReadonlyMap<string, readonly StockOnHand[]>;

/**
 * **Le stock publié, kits virtuels compris** (`plan-stock.md`, § 7.5) : un
 * article ordinaire se lit au solde ; un kit virtuel se calcule, emplacement
 * par emplacement, sur ses composants, et le dit (`computed`).
 */
@Injectable()
export class KitAwareStockOnHand extends StockOnHandReader {
  constructor(
    private readonly held: HeldStockReader,
    private readonly kits: VirtualKitsReader,
  ) {
    super();
  }

  async onHandOf(skus: readonly string[]): Promise<HeldBySku> {
    const contents = await this.kits.among(skus);
    if (contents.size === 0) {
      return this.held.of(skus);
    }
    const held = await this.held.of([...new Set([...skus, ...componentsOf(contents)])]);
    const asked = new Set(skus);
    return new Map(
      [...held, ...computedStock(contents, held)].filter(
        ([sku, stock]) => asked.has(sku) && stock.length > 0,
      ),
    );
  }
}

/** Le même calcul, pour un emplacement entier : chaque kit virtuel que ses pièces permettent. */
@Injectable()
export class KitAwareLocationStock extends LocationStockReader {
  constructor(
    private readonly held: HeldStockReader,
    private readonly recipes: KitRecipeReader,
  ) {
    super();
  }

  async at(locationId: string): Promise<readonly StockOnHand[]> {
    const [held, kits] = await Promise.all([
      this.held.at(locationId),
      this.recipes.list({ status: "active", mode: "virtual" }),
    ]);
    const contents = new Map(kits.map(({ kitSku, components }) => [kitSku, components]));
    const computed = computedStock(contents, new Map(held.map((stock) => [stock.sku, [stock]])));
    return [...held, ...[...computed.values()].flat()].sort((a, b) => compareCodes(a.sku, b.sku));
  }
}

function componentsOf(contents: VirtualKitContents): readonly string[] {
  return [...contents.values()].flat().map(({ sku }) => sku);
}

/** Chaque kit, aux emplacements où TOUS ses composants ont des pièces ; ni physique ni réservé. */
function computedStock(contents: VirtualKitContents, held: HeldBySku): HeldBySku {
  return new Map(
    [...contents].map(([kitSku, components]) => {
      const [first, ...others] = components.map(({ sku }) => held.get(sku) ?? []);
      const shared = (first ?? []).filter(({ locationId }) =>
        others.every((stock) => stock.some((here) => here.locationId === locationId)),
      );
      return [
        kitSku,
        shared.map(({ locationId, locationName, locationKind }) => ({
          ...{ sku: kitSku, locationId, locationName, locationKind },
          ...{ onHand: 0, reserved: 0, computed: true },
          available: kitsAvailable(
            components,
            (sku) =>
              held.get(sku)?.find((stock) => stock.locationId === locationId)?.available ?? 0,
          ),
        })),
      ];
    }),
  );
}
