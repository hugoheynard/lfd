import { NO_TRANSLATIONS } from "../../domain/catalog-translations.js";
import type { CatalogFamily } from "../../domain/catalog-family.js";
import {
  CatalogReader,
  type ResolvedCatalogItem,
  type ShopAudience,
} from "../../domain/ports/catalog.reader.js";
import { PAINS, VIENNOISERIES } from "../../domain/__tests__/families.fixture.js";
import { CatalogSellableArticlesReader } from "../catalog-sellable-articles.reader.js";
import { viewerAudience, type CatalogViewer } from "../../domain/catalog-viewer.js";

/**
 * **Les articles vendables des raccourcis du fournil** : les deux audiences,
 * chaque produit une fois sous son SKU produit, dans l'ordre du catalogue.
 */

function item(
  productSku: string,
  of: CatalogFamily,
  overrides: Partial<ResolvedCatalogItem> = {},
): ResolvedCatalogItem {
  return {
    sku: `${productSku}-1`,
    productSku,
    name: `Nom ${productSku}`,
    unitPriceMillicents: 200_000,
    pimPriceMillicents: 200_000,
    vatRate: 5.5,
    categoryId: of.id,
    categoryName: of.name,
    audience: "both",
    reservation: "none",
    menu: "on",
    translations: {
      name: NO_TRANSLATIONS,
      note: NO_TRANSLATIONS,
      description: NO_TRANSLATIONS,
      categoryName: NO_TRANSLATIONS,
    },
    family: of,
    isDefault: true,
    saleUnit: "piece",
    weightMinGrams: null,
    weightStepGrams: null,
    minQuantities: { pro: null, public: null },
    orderMultiples: { pro: null, public: null },
    isFeatured: false,
    allergens: null,
    shopAllergens: { codes: null, incomplete: false, precautionary: false, texts: null },
    orderTimeLimit: null,
    note: null,
    description: null,
    image: null,
    thumbnail: null,
    ...overrides,
  };
}

/** Le catalogue doublé : il ÉTEND le port, et ne sert que la liste vendable. */
class Catalog extends CatalogReader {
  constructor(private readonly byAudience: Readonly<Record<ShopAudience, ResolvedCatalogItem[]>>) {
    super();
  }

  listSellable(viewer: CatalogViewer): Promise<ResolvedCatalogItem[]> {
    const audience = viewerAudience(viewer);
    return Promise.resolve(this.byAudience[audience]);
  }

  findByShopSku(): Promise<ResolvedCatalogItem | null> {
    return Promise.reject(new Error("lecture inattendue"));
  }

  listByShopSkus(): Promise<ReadonlyMap<string, ResolvedCatalogItem>> {
    return Promise.reject(new Error("lecture inattendue"));
  }
}

describe("CatalogSellableArticlesReader", () => {
  it("réunit les deux audiences, chaque produit une fois, par famille puis ordre lu", async () => {
    const catalog = new Catalog({
      pro: [item("VIE-002", VIENNOISERIES), item("PAI-001", PAINS), item("VIE-001", VIENNOISERIES)],
      public: [item("VIE-001", VIENNOISERIES), item("VIE-009", VIENNOISERIES)],
    });

    const articles = await new CatalogSellableArticlesReader(catalog).sellableArticles();

    // Sous la référence de la déclinaison par défaut depuis la bascule
    // (`plan-defaut-sous-sa-reference.md`, L3) : `VIE-002` jusque-là.
    expect(articles.map((article) => article.sku)).toEqual([
      "VIE-002-1",
      "VIE-001-1",
      "VIE-009-1",
      "PAI-001-1",
    ]);
    expect(articles[0]).toEqual({
      sku: "VIE-002-1",
      name: "Nom VIE-002",
      familyId: "fam-vien",
      familyName: "Viennoiseries",
      saleUnit: "piece",
    });
  });

  it("dit l'unité de l'article : au poids, le fournil règle ses raccourcis en grammes (P6)", async () => {
    const catalog = new Catalog({
      pro: [item("SAU-001", VIENNOISERIES, { saleUnit: "weight", weightStepGrams: 50 })],
      public: [item("VIE-001", VIENNOISERIES)],
    });

    const articles = await new CatalogSellableArticlesReader(catalog).sellableArticles();

    expect(articles.map((article) => [article.sku, article.saleUnit])).toEqual([
      ["SAU-001-1", "weight"],
      ["VIE-001-1", "piece"],
    ]);
  });

  it("ne garde que l'unité par défaut — le carton n'est pas une ligne de plus", async () => {
    const catalog = new Catalog({
      pro: [item("VIE-001", VIENNOISERIES, { sku: "VIE-001-2", isDefault: false })],
      public: [],
    });

    expect(await new CatalogSellableArticlesReader(catalog).sellableArticles()).toEqual([]);
  });
});
