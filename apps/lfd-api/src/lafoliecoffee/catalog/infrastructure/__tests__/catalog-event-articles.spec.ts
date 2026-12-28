import type { UnsealedCatalogItem } from "../../domain/ports/product-catalog.reader.js";
import { CatalogEventArticles } from "../catalog-event-articles.js";
import { InMemoryProductCatalog } from "../in-memory-product-catalog.js";

function article(over: Partial<UnsealedCatalogItem>): UnsealedCatalogItem {
  return {
    sku: "VIE-001",
    name: "Croissant",
    unitPriceMillicents: 220_000,
    vatRate: 5.5,
    family: null,
    allergens: null,
    orderTimeLimit: null,
    ...over,
  };
}

const articles = new CatalogEventArticles(
  new InMemoryProductCatalog([
    article({}),
    article({ sku: "TOM-001", name: "Tomme", saleUnit: "weight" }),
  ]),
);

describe("CatalogEventArticles", () => {
  it("rend le nom et l'unité de vente, jamais un prix", async () => {
    const listed = await articles.list();
    expect(listed).toHaveLength(2);
    expect(listed).toContainEqual({ sku: "VIE-001", name: "Croissant", saleUnit: "piece" });
    expect(listed).toContainEqual({ sku: "TOM-001", name: "Tomme", saleUnit: "weight" });
  });

  it("résout les SKU demandés ; un inconnu est absent", async () => {
    const found = await articles.resolve(["TOM-001", "ABSENT"]);
    expect([...found]).toEqual([
      ["TOM-001", { sku: "TOM-001", name: "Tomme", saleUnit: "weight" }],
    ]);
  });
});
