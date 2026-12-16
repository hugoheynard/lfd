import {
  VariantSnapshotReader,
  type VariantSnapshot,
} from "../../../../catalogue/channels/index.js";
import { GetArticleLabelsHandler } from "../get-article-labels.js";

const TEE: VariantSnapshot = {
  sku: "TEE",
  variantId: "v1",
  productId: "p1",
  productName: { fr: "T-shirt" },
  sizeCode: "M",
  colourName: { fr: "Noir" },
  formatLabel: null,
  priceCents: 2500,
  vatRateBasisPoints: 2000,
  parcel: null,
  gtin: "3760000000017",
};

class Catalogue extends VariantSnapshotReader {
  readonly asked: (readonly string[])[] = [];

  snapshotsOf(skus: readonly string[]): Promise<ReadonlyMap<string, VariantSnapshot>> {
    this.asked.push(skus);
    const bare = { ...TEE, sku: "BARE", gtin: null, priceCents: null };
    const all = [TEE, bare].filter(({ sku }) => skus.includes(sku));
    return Promise.resolve(new Map(all.map((variant) => [variant.sku, variant])));
  }
}

describe("GetArticleLabelsHandler", () => {
  it("répond à chaque SKU, dans l'ordre, en une seule lecture du catalogue", async () => {
    const catalogue = new Catalogue();
    const skus = ["?", "BARE", "TEE"];
    const article = {
      productId: "p1",
      productName: { fr: "T-shirt" },
      sizeCode: "M",
      colourName: { fr: "Noir" },
    };
    expect(await new GetArticleLabelsHandler(catalogue).execute({ skus })).toEqual([
      { sku: "?", article: null, gtin: null, priceCents: null },
      { sku: "BARE", article, gtin: null, priceCents: null },
      { sku: "TEE", article, gtin: "3760000000017", priceCents: 2500 },
    ]);
    expect(catalogue.asked).toEqual([skus]);
  });
});
