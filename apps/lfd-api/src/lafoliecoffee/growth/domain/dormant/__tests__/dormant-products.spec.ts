import { dormantProductsOf, type ServedProductTally } from "../dormant-products.js";

const served = (
  sku: string,
  lastOrderedOn: string | null,
  receivedOn = "2026-01-01",
): ServedProductTally => ({
  sku,
  name: `Produit ${sku}`,
  familyName: "Viennoiseries",
  receivedOn,
  lastOrderedOn,
});

describe("dormantProductsOf", () => {
  const today = "2026-03-31";

  it("range les jamais commandés et les endormis, et laisse les éveillés", () => {
    const view = dormantProductsOf(today, 30, [
      served("AWAKE", "2026-03-30"),
      served("EDGE", "2026-03-01"),
      served("ASLEEP", "2026-02-28"),
      served("NEVER", null),
    ]);
    expect(view.since).toBe("2026-03-01");
    expect(view.days).toBe(30);
    expect(view.neverOrdered.map((row) => row.sku)).toEqual(["NEVER"]);
    expect(view.asleep).toEqual([
      {
        sku: "ASLEEP",
        name: "Produit ASLEEP",
        familyName: "Viennoiseries",
        receivedOn: "2026-01-01",
        lastOrderedOn: "2026-02-28",
      },
    ]);
  });

  it("trie les endormis du plus endormi, les jamais commandés du plus anciennement arrivé", () => {
    const view = dormantProductsOf(today, 7, [
      served("B", "2026-03-01"),
      served("A", "2026-01-15"),
      served("NEW", null, "2026-03-30"),
      served("OLD", null, "2025-11-02"),
    ]);
    expect(view.asleep.map((row) => row.sku)).toEqual(["A", "B"]);
    expect(view.neverOrdered.map((row) => row.sku)).toEqual(["OLD", "NEW"]);
  });

  it("n'a rien à dire d'un catalogue vide", () => {
    expect(dormantProductsOf(today, 30, [])).toMatchObject({ neverOrdered: [], asleep: [] });
  });
});
