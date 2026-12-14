import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { InMemoryProducts } from "../../../product/application/__tests__/product-doubles.js";
import {
  GOODIES,
  readyMug,
  readyTee,
  rules,
} from "../../../product/domain/entities/__tests__/publication-fixtures.js";
import type { ListingRow } from "../../domain/listing-rows.js";
import { ListingProjection } from "../../domain/ports/listing-projection.js";
import { ListingRebuildSources } from "../../domain/ports/listing-rebuild-sources.js";
import { RebuildListingHandler } from "../rebuild-listing.js";

class RecordingProjection extends ListingProjection {
  readonly rows = new Map<string, readonly ListingRow[]>();

  constructor(private readonly calls: string[]) {
    super();
  }

  replace(productId: string, rows: readonly ListingRow[]): Promise<void> {
    this.calls.push(`replace:${productId}:${String(rows.length)}`);
    this.rows.set(productId, rows);
    return Promise.resolve();
  }
}

class FixedSources extends ListingRebuildSources {
  constructor(private readonly ids: readonly string[]) {
    super();
  }

  productIdsToReflect(): Promise<readonly string[]> {
    return Promise.resolve(this.ids);
  }
}

function world(ids: readonly string[]) {
  const calls: string[] = [];
  const products = new InMemoryProducts(calls);
  const projection = new RecordingProjection(calls);
  const handler = new RebuildListingHandler(
    new FixedSources(ids),
    products,
    projection,
    new DirectUnitOfWork(),
  );
  return { calls, products, projection, handler };
}

describe("RebuildListingHandler — la vitrine reconstruite depuis les produits", () => {
  it("récrit chaque produit en ligne, et vide celui qui n'y est plus", async () => {
    const tee = readyTee();
    tee.publication.publish(rules());
    const mug = readyMug();
    const { calls, products, projection, handler } = world([tee.id, mug.id]);
    products.seed(tee);
    products.seed(mug);

    await handler.execute();

    expect(calls).toEqual([
      `load:${tee.id}`,
      `replace:${tee.id}:4`,
      `load:${mug.id}`,
      `replace:${mug.id}:0`,
    ]);
    expect(projection.rows.get(tee.id)?.every((row) => row.productId === tee.id)).toBe(true);
  });

  it("vide les lignes d'un produit que le dépôt ne connaît pas", async () => {
    const { projection, handler } = world(["fantome"]);

    await handler.execute();

    expect(projection.rows.get("fantome")).toEqual([]);
  });

  it("rejouée, écrit exactement les mêmes lignes", async () => {
    const mug = readyMug();
    mug.publication.publish(rules(GOODIES));
    const { products, projection, handler } = world([mug.id]);
    products.seed(mug);

    await handler.execute();
    const first = projection.rows.get(mug.id);
    await handler.execute();

    expect(projection.rows.get(mug.id)).toEqual(first);
    expect(first).toHaveLength(1);
  });
});
