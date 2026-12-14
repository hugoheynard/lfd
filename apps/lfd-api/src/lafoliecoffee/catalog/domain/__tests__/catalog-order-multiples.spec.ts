import { NO_CATALOG_ORDER_MULTIPLES, orderMultipleFor } from "../catalog-order-multiples.js";

/** Le multiple de qui commande (`plan-multiple-de-commande.md`, X2) : par audience. */
describe("orderMultipleFor", () => {
  const multiples = { pro: 12, public: 6 };

  it("lit le multiple de chaque clientèle", () => {
    expect(orderMultipleFor(multiples, "pro")).toBe(12);
    expect(orderMultipleFor(multiples, "public")).toBe(6);
  });

  it("rend `null` quand la clientèle n'a pas de multiple", () => {
    expect(orderMultipleFor({ pro: 12, public: null }, "public")).toBeNull();
    expect(orderMultipleFor(NO_CATALOG_ORDER_MULTIPLES, "pro")).toBeNull();
  });
});
