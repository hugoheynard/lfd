import { FulfillmentRouting, type LineToServe } from "../fulfillment-routing.js";

type Offer = Readonly<Record<string, Readonly<Record<string, number>>>>;

const line = (ref: string, pieces: Readonly<Record<string, number>>): LineToServe => ({
  ref,
  pieces: Object.entries(pieces).map(([sku, quantity]) => ({ sku, quantity })),
});
const plan = (offer: Offer, ...lines: readonly LineToServe[]) =>
  new FulfillmentRouting(Object.keys(offer), (source, sku) => offer[source]?.[sku] ?? 0).plan(
    lines,
  );

describe("FulfillmentRouting — d'où part une commande", () => {
  it("le stock du web d'abord, quand il suffit", () => {
    expect(plan({ web: { TEE: 1 }, shop: { TEE: 9 } }, line("l1", { TEE: 1 }))).toEqual({
      served: [{ ref: "l1", sourceId: "web" }],
      unserved: [],
    });
  });

  it("une seule boutique plutôt que deux colis, même si le web sert une partie", () => {
    const found = plan(
      { web: { TEE: 1 }, first: { CAP: 1 }, second: { TEE: 1, CAP: 1 } },
      line("l1", { TEE: 1 }),
      line("l2", { CAP: 1 }),
    );
    expect(found.served.map(({ sourceId }) => sourceId)).toEqual(["second", "second"]);
  });

  it("coupe quand personne ne sert tout, le moins de colis possible", () => {
    const found = plan(
      { web: { TEE: 1 }, shop: { CAP: 1, MUG: 1 } },
      line("l1", { TEE: 1 }),
      line("l2", { CAP: 1 }),
      line("l3", { MUG: 1 }),
    );
    expect(found).toEqual({
      served: [
        { ref: "l2", sourceId: "shop" },
        { ref: "l3", sourceId: "shop" },
        { ref: "l1", sourceId: "web" },
      ],
      unserved: [],
    });
  });

  it("deux lignes du même article s'en partagent les pièces", () => {
    const found = plan({ web: { TEE: 3 } }, line("l1", { TEE: 2 }), line("l2", { TEE: 2 }));
    expect(found).toEqual({ served: [{ ref: "l1", sourceId: "web" }], unserved: ["l2"] });
  });

  it("une ligne ne se coupe jamais, ni un kit entre deux sources", () => {
    expect(plan({ a: { TEE: 1 }, b: { TEE: 1 } }, line("l1", { TEE: 2 })).unserved).toEqual(["l1"]);
    expect(
      plan({ a: { TEE: 1 }, b: { CAP: 1 } }, line("kit", { TEE: 1, CAP: 1 })).unserved,
    ).toEqual(["kit"]);
  });

  it("à égalité, l'ordre d'essai décide ; sans source ni ligne, rien", () => {
    expect(plan({ first: { TEE: 1 }, second: { TEE: 1 } }, line("l1", { TEE: 1 })).served).toEqual([
      { ref: "l1", sourceId: "first" },
    ]);
    expect(plan({}, line("l1", { TEE: 1 }))).toEqual({ served: [], unserved: ["l1"] });
    expect(plan({ web: { TEE: 1 } })).toEqual({ served: [], unserved: [] });
  });
});
