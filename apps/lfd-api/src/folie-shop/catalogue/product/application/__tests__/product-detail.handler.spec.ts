import { ProductPriceHistoryReader } from "../../domain/ports/product-price-history.reader.js";
import {
  ProductReader,
  type ProductListFilter,
  type ProductSummaryView,
  type ProductView,
  type VariantView,
} from "../../domain/ports/product.reader.js";
import type { PriceChange } from "../../domain/services/lowest-price.js";
import { draft } from "../../domain/entities/__tests__/product-fixtures.js";
import { ProductNotFoundError } from "../../domain/errors/product-errors.js";
import { GetProductHandler, GetProductQuery } from "../../lifecycle/get-product.js";
import { NOW, productWorld, type ProductWorld } from "./product-doubles.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const daysBeforeNow = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

function variant(id: string, priceCents: number | null): VariantView {
  return {
    id,
    sku: `SKU-${id}`,
    sizeId: null,
    colourId: null,
    formatId: null,
    priceCents,
    status: "active",
    parcel: null,
    effectiveParcel: null,
    gtin: null,
    supplierReference: null,
  };
}

const VIEW: ProductView = {
  id: "prod-1",
  code: "TEE",
  name: { fr: "T-shirt Folie" },
  categoryId: "cat-tees",
  categoryName: { fr: "T-shirts" },
  status: "draft",
  productionReference: null,
  axes: { sizeChartId: null, colourIds: [], formats: [] },
  defaultVariantId: "v-1",
  variants: [variant("v-1", 2500), variant("v-2", null)],
  garment: { composition: null, careInstructions: [], traceability: null },
  fitting: { fit: null, model: null },
  media: { gallery: [], colours: [] },
  slug: null,
  formerSlugs: [],
  seo: { title: null, description: null },
};

/** Le lecteur de la vue : rend la vue rangée, et note ses appels dans le fil commun. */
class StubProductReader extends ProductReader {
  constructor(
    private readonly calls: string[],
    private readonly view: ProductView | null,
  ) {
    super();
  }

  list(filter: ProductListFilter): Promise<readonly ProductSummaryView[]> {
    this.calls.push(`list:${filter.status}`);
    return Promise.resolve([]);
  }

  one(id: string): Promise<ProductView | null> {
    this.calls.push(`view:${id}`);
    return Promise.resolve(this.view?.id === id ? this.view : null);
  }
}

class InMemoryPriceHistories extends ProductPriceHistoryReader {
  constructor(
    private readonly calls: string[],
    private readonly changes: readonly PriceChange[],
  ) {
    super();
  }

  ofProduct(productId: string): Promise<readonly PriceChange[]> {
    this.calls.push(`prices:${productId}`);
    return Promise.resolve(this.changes);
  }
}

function handler(
  world: ProductWorld,
  view: ProductView | null,
  changes: readonly PriceChange[] = [],
): GetProductHandler {
  return new GetProductHandler(
    new StubProductReader(world.calls, view),
    world.products,
    world.publication,
    new InMemoryPriceHistories(world.calls, changes),
    world.clock,
  );
}

describe("GetProductHandler", () => {
  it("rend la vue, ses manques de publication et le nom de sa catégorie, sans rien écrire", async () => {
    const world = productWorld();
    world.products.seed(draft());

    const detail = await handler(world, VIEW).execute(new GetProductQuery("prod-1"));

    expect(detail.categoryName.fr).toBe("T-shirts");
    expect(detail.publicationGaps.map((gap) => gap.kind)).toEqual([
      "variants_without_price",
      "variants_without_weight",
      "no_image",
      "slug_missing",
    ]);
    expect(world.products.saves).toBe(0);
    expect(world.calls.filter((call) => call.startsWith("prices:"))).toEqual(["prices:prod-1"]);
  });

  it("donne à chaque déclinaison le prix le plus bas des 30 jours qui précèdent l'horloge", async () => {
    const world = productWorld();
    world.products.seed(draft());
    const changes: PriceChange[] = [
      { variantId: "v-1", at: daysBeforeNow(60), fromCents: null, toCents: 3000 },
      { variantId: "v-1", at: daysBeforeNow(10), fromCents: 3000, toCents: 1900 },
      { variantId: "v-1", at: daysBeforeNow(2), fromCents: 1900, toCents: 2500 },
      // Hors fenêtre et remplacé avant son début : il ne compte plus.
      { variantId: "v-2", at: daysBeforeNow(45), fromCents: null, toCents: 900 },
      { variantId: "v-2", at: daysBeforeNow(40), fromCents: 900, toCents: 1200 },
    ];

    const detail = await handler(world, VIEW, changes).execute(new GetProductQuery("prod-1"));

    expect(detail.variants.map((v) => [v.id, v.lowestPriceCents30d])).toEqual([
      ["v-1", 1900],
      ["v-2", 1200],
    ]);
  });

  it("rend `null` pour une déclinaison sans historique", async () => {
    const world = productWorld();
    world.products.seed(draft());

    const detail = await handler(world, VIEW).execute(new GetProductQuery("prod-1"));

    expect(detail.variants.map((v) => v.lowestPriceCents30d)).toEqual([null, null]);
  });

  it("répond 404 sans lire l'historique quand le produit n'existe pas ou est supprimé", async () => {
    const world = productWorld();

    await expect(handler(world, null).execute(new GetProductQuery("prod-1"))).rejects.toThrow(
      ProductNotFoundError,
    );
    expect(world.calls).toEqual(["view:prod-1"]);
  });
});
