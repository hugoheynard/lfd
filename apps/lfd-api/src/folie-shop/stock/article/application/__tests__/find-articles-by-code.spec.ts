import { KnownArticles, labelOf } from "../../../../catalogue/channels/__tests__/known-articles.js";
import { VariantByBarcodeReader } from "../../../../catalogue/channels/index.js";
import { FindArticlesByCodeHandler } from "../find-articles-by-code.js";

class Barcodes extends VariantByBarcodeReader {
  skusByCode(codes: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const all = new Map([
      ["3760000000017", "TEE"],
      ["TEE", "TEE"],
    ]);
    return Promise.resolve(new Map([...all].filter(([code]) => codes.includes(code))));
  }
}

describe("FindArticlesByCodeHandler", () => {
  it("répond à chaque code, dans l'ordre, et dit inconnu un code inconnu", async () => {
    const catalogue = new KnownArticles("TEE");
    const codes = ["?", "3760000000017", "TEE"];
    expect(
      await new FindArticlesByCodeHandler(new Barcodes(), catalogue).execute({ codes }),
    ).toEqual([
      { code: "?", known: false, sku: null, article: null },
      { code: "3760000000017", known: true, sku: "TEE", article: labelOf("TEE") },
      { code: "TEE", known: true, sku: "TEE", article: labelOf("TEE") },
    ]);
    expect(catalogue.asked).toEqual([["TEE"]]);
  });
});
