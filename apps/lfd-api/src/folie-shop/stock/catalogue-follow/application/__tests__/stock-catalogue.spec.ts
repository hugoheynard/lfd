import {
  ActiveVariantsReader,
  ArchivedVariantsReader,
  type ActiveVariant,
  type NamedVariant,
} from "../../../../catalogue/channels/index.js";
import { StockTotalsReader } from "../../domain/stock-totals.reader.js";
import { ListArchivedProductStockHandler } from "../list-archived-product-stock.js";
import { ListVariantsWithoutStockHandler } from "../list-variants-without-stock.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

const variant = (sku: string): NamedVariant => ({
  ...{ sku, productId: `p-${sku}` },
  productName: { fr: sku },
});

class Totals extends StockTotalsReader {
  totals(): Promise<ReadonlyMap<string, number>> {
    return Promise.resolve(
      new Map([
        ["TEE", 3],
        ["OLD", 42],
      ]),
    );
  }
}

class Archived extends ArchivedVariantsReader {
  archivedAmong(skus: readonly string[]): Promise<ReadonlyMap<string, NamedVariant>> {
    const old = ["OLD", "GONE"].filter((sku) => skus.includes(sku));
    return Promise.resolve(new Map(old.map((sku) => [sku, variant(sku)])));
  }
}

class Active extends ActiveVariantsReader {
  all(): Promise<readonly ActiveVariant[]> {
    return Promise.resolve(
      ["TEE", "CAP"].map((sku) => ({ ...variant(sku), productPublished: true })),
    );
  }
}

describe("le stock face au catalogue", () => {
  it("montre les pièces qui restent d'un produit archivé", async () => {
    const left = await new ListArchivedProductStockHandler(new Totals(), new Archived()).execute();
    expect(left).toEqual([{ ...variant("OLD"), pieces: 42 }]);
  });

  it("montre les déclinaisons actives sans une pièce", async () => {
    const without = await new ListVariantsWithoutStockHandler(
      new Totals(),
      new Active(),
      new InMemoryVirtualKits(),
    ).execute();
    expect(without.map((one) => one.sku)).toEqual(["CAP"]);
  });
});
