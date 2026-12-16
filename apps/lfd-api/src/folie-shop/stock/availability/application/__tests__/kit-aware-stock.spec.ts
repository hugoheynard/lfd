import type { StockOnHand } from "../../../channels/stock-on-hand.reader.js";
import {
  CalculatedKitRecipes,
  InMemoryKitRecipes,
} from "../../../kit/application/__tests__/kit-doubles.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";
import { declared } from "../../../kit/domain/entities/__tests__/kit-fixtures.js";
import { HeldStockReader } from "../../domain/ports/held-stock.reader.js";
import { KitAwareLocationStock, KitAwareStockOnHand } from "../kit-aware-stock.js";

const held = (sku: string, locationId: string, onHand: number, reserved = 0): StockOnHand => ({
  ...{ sku, locationId, locationName: locationId, locationKind: "shop" },
  ...{ onHand, reserved, available: onHand - reserved, computed: false },
});

class HeldRows extends HeldStockReader {
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly rows: readonly StockOnHand[]) {
    super();
  }

  of(skus: readonly string[]): Promise<ReadonlyMap<string, readonly StockOnHand[]>> {
    this.asked.push(skus);
    const found = new Map<string, StockOnHand[]>();
    for (const row of this.rows.filter(({ sku }) => skus.includes(sku))) {
      found.set(row.sku, [...(found.get(row.sku) ?? []), row]);
    }
    return Promise.resolve(found);
  }

  at(locationId: string): Promise<readonly StockOnHand[]> {
    return Promise.resolve(this.rows.filter((row) => row.locationId === locationId));
  }
}

const ROWS = [
  held("MUG", "a", 5, 1),
  held("TEE", "a", 7, 1),
  held("MUG", "b", 5),
  held("MUG", "c", 2, 2),
  held("TEE", "c", 9),
];
const kits = () => new InMemoryVirtualKits().declare("BOX", { MUG: 1, TEE: 2 });

describe("Le stock publié, kits virtuels compris", () => {
  it("se calcule par emplacement sur le disponible, et le dit ; il n'a ni physique ni réservé", async () => {
    const found = await new KitAwareStockOnHand(new HeldRows(ROWS), kits()).onHandOf(["BOX"]);
    expect([...found.keys()]).toEqual(["BOX"]);
    expect(found.get("BOX")).toEqual([
      { ...held("BOX", "a", 0), available: 3, computed: true },
      { ...held("BOX", "c", 0), available: 0, computed: true },
    ]);
  });

  it("une seule lecture des soldes, composants compris ; un article ordinaire reste au solde", async () => {
    const rows = new HeldRows(ROWS);
    const found = await new KitAwareStockOnHand(rows, kits()).onHandOf(["BOX", "MUG"]);
    expect(rows.asked).toEqual([["BOX", "MUG", "TEE"]]);
    expect(found.get("MUG")?.every(({ computed }) => !computed)).toBe(true);
    expect(found.has("TEE")).toBe(false);
  });

  it("sans composant nulle part, le kit n'a pas d'entrée, comme un article sans pièce", async () => {
    const found = await new KitAwareStockOnHand(new HeldRows([]), kits()).onHandOf(["BOX"]);
    expect(found.size).toBe(0);
  });

  it("un emplacement montre les kits virtuels que ses pièces permettent, pas les assemblés", async () => {
    const recipes = new InMemoryKitRecipes();
    await recipes.save(declared({ mode: "virtual" }));
    await recipes.save(
      declared({ id: "r2", kitSku: "TEE", components: [{ sku: "MUG", quantity: 1 }] }),
    );
    const at = new KitAwareLocationStock(new HeldRows(ROWS), new CalculatedKitRecipes(recipes));
    expect(
      (await at.at("a")).map(({ sku, available, computed }) => [sku, available, computed]),
    ).toEqual([
      ["BOX", 3, true],
      ["MUG", 4, false],
      ["TEE", 6, false],
    ]);
    expect((await at.at("b")).map(({ sku }) => sku)).toEqual(["MUG"]);
  });
});
