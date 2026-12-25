import { CatalogViewers } from "../../../../catalog/application/catalog-viewers.service.js";
import type { CatalogViewer } from "../../../../catalog/domain/catalog-viewer.js";
import type { CatalogItem } from "../../../../catalog/domain/ports/product-catalog.reader.js";
import { InMemoryProductCatalog } from "../../../../catalog/infrastructure/in-memory-product-catalog.js";
import { InMemoryServedCompanies } from "../../../../catalog/infrastructure/in-memory-served-companies.js";
import { OrderEntryGiftValues } from "../order-entry-gift-values.js";

const CIDER = "CID-1";

/** Le catalogue garde le lecteur qui l'interroge. */
class WatchedCatalog extends InMemoryProductCatalog {
  readonly viewers: CatalogViewer[] = [];

  override resolveMany(
    skus: readonly string[],
    viewer?: CatalogViewer,
  ): Promise<ReadonlyMap<string, CatalogItem>> {
    if (viewer !== undefined) {
      this.viewers.push(viewer);
    }
    return super.resolveMany(skus);
  }
}

function scene(unitPriceMillicents: number) {
  const catalog = new WatchedCatalog([
    {
      sku: CIDER,
      name: "Cidre",
      unitPriceMillicents,
      vatRate: 20,
      family: null,
      allergens: null,
      orderTimeLimit: null,
    },
  ]);
  return {
    catalog,
    values: new OrderEntryGiftValues(catalog, new CatalogViewers(new InMemoryServedCompanies())),
  };
}

describe("OrderEntryGiftValues", () => {
  it("un particulier : hors taxe, et l'étiquette taxe comprise", async () => {
    const { values, catalog } = scene(666_667);

    expect(await values.valueOf(CIDER, { companyId: null, clientele: "public" })).toEqual({
      millicents: 666_667,
      ttcCents: 800,
    });
    expect(catalog.viewers).toMatchObject([{ kind: "public" }]);
  });

  it("un pro : hors taxe seulement, lu comme son rayon", async () => {
    const { values, catalog } = scene(500_000);

    expect(await values.valueOf(CIDER, { companyId: "co_1", clientele: "pro" })).toEqual({
      millicents: 500_000,
      ttcCents: null,
    });
    // `served` : un article verrouillé pour lui est absent, jamais refusé.
    expect(catalog.viewers).toMatchObject([{ kind: "pro", show: "served" }]);
  });

  it("un article qu'il ne peut pas acheter, ou gratuit, n'a pas de valeur", async () => {
    const buyer = { companyId: null, clientele: "public" } as const;

    expect(await scene(500_000).values.valueOf("INCONNU", buyer)).toBeNull();
    expect(await scene(0).values.valueOf(CIDER, buyer)).toBeNull();
  });
});
