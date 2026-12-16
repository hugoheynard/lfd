import { SellableVariantsReader, type Sellability } from "../../../../catalogue/channels/index.js";
import { VirtualKitsReader, type VirtualKitComponent } from "../../../../stock/channels/index.js";
import { assertOrderable } from "../../domain/orderable-skus.js";
import {
  UnknownSkuError,
  VirtualKitNotOrderableError,
} from "../../domain/purchasing-shared-errors.js";
import { CatalogueAndKitStandings } from "../sku-standings.js";

class Catalogue extends SellableVariantsReader {
  sellabilityOf(): Promise<ReadonlyMap<string, Sellability>> {
    const sellable = { active: true, productPublished: true, sellable: true };
    return Promise.resolve(new Map(["BOX", "MUG"].map((sku) => [sku, sellable])));
  }
}

class Kits extends VirtualKitsReader {
  among(): Promise<ReadonlyMap<string, readonly VirtualKitComponent[]>> {
    return Promise.resolve(new Map([["BOX", [{ sku: "MUG", quantity: 2 }]]]));
  }
}

describe("Ce qui se commande à un fournisseur", () => {
  it("un article ordinaire, jamais un kit virtuel : ses composants s'achètent", async () => {
    const standings = await new CatalogueAndKitStandings(new Catalogue(), new Kits()).sellabilityOf(
      ["BOX", "MUG", "GHOST"],
    );
    expect(() => assertOrderable(["MUG"], standings)).not.toThrow();
    expect(() => assertOrderable(["MUG", "BOX"], standings)).toThrow(VirtualKitNotOrderableError);
    expect(() => assertOrderable(["GHOST"], standings)).toThrow(UnknownSkuError);
  });
});
