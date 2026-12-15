import { articleLabeller } from "../article-label.js";
import { KnownArticles, labelOf } from "./known-articles.js";

describe("articleLabeller", () => {
  it("nomme chaque ligne sans la changer, en un seul lot sans doublon", async () => {
    const catalogue = new KnownArticles("TEE");
    const lines = [
      { sku: "TEE", pieces: 2 },
      { sku: "TEE", pieces: 5 },
      { sku: "CAP", pieces: 1 },
    ];
    const label = await articleLabeller(catalogue, lines);
    expect(lines.map(label)).toEqual([
      { sku: "TEE", pieces: 2, article: labelOf("TEE") },
      { sku: "TEE", pieces: 5, article: labelOf("TEE") },
      { sku: "CAP", pieces: 1, article: null },
    ]);
    expect(catalogue.asked).toEqual([["TEE", "CAP"]]);
  });
});
