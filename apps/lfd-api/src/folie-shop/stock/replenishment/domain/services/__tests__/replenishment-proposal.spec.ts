import type { ShortShelf, WarehouseOffer } from "../../ports/replenishment-needs.reader.js";
import { proposeReplenishment } from "../replenishment-proposal.js";

const short = (locationId: string, over: Partial<ShortShelf> = {}): ShortShelf => ({
  ...{ locationId, locationName: `Boutique ${locationId}`, locationKind: "shop", hostId: null },
  ...{ sku: "TEE", minimum: 4, target: 10, available: 0, incoming: 0, drafted: 0 },
  ...over,
});
const offer = (warehouseId: string, pieces: number, sku = "TEE"): WarehouseOffer => ({
  ...{ warehouseId, warehouseName: `Entrepôt ${warehouseId}`, sku, pieces },
});
/** `origine>destination:SKU` → pièces. */
const sent = (shelves: readonly ShortShelf[], offers: readonly WarehouseOffer[]) =>
  Object.fromEntries(
    proposeReplenishment(shelves, offers).routes.flatMap((route) =>
      route.lines.map((line) => [
        `${route.origin.id}>${route.destination.id}:${line.sku}`,
        line.quantity,
      ]),
    ),
  );

describe("proposeReplenishment — une seule boutique", () => {
  it("remonte à la cible, depuis l'entrepôt qui a le plus de pièces", () => {
    expect(sent([short("a", { available: 3 })], [offer("w1", 8), offer("w2", 20)])).toEqual({
      "w2>a:TEE": 7,
    });
  });

  it("jamais plus que le disponible, et dit ce qui manque", () => {
    const { routes, unmet } = proposeReplenishment([short("a")], [offer("w1", 6)]);
    expect(routes[0]?.lines).toEqual([
      {
        ...{ sku: "TEE", quantity: 6, minimum: 4, target: 10 },
        ...{ available: 0, incoming: 0, drafted: 0 },
      },
    ]);
    expect(unmet).toEqual([{ location: { id: "a", name: "Boutique a" }, sku: "TEE", missing: 4 }]);
  });

  it("ce qui est déjà en route ou au brouillon ne se redemande pas", () => {
    expect(sent([short("a", { incoming: 1, drafted: 2 })], [offer("w1", 50)])).toEqual({
      "w1>a:TEE": 7,
    });
    expect(sent([short("a", { incoming: 2, drafted: 2 })], [offer("w1", 50)])).toEqual({});
  });

  it("sans aucune pièce nulle part, ne propose rien mais nomme le besoin", () => {
    const { routes, unmet } = proposeReplenishment([short("a")], []);
    expect(routes).toEqual([]);
    expect(unmet).toMatchObject([{ sku: "TEE", missing: 10 }]);
  });

  it("à égalité entre deux entrepôts, le même à chaque lecture", () => {
    expect(sent([short("a")], [offer("w2", 20), offer("w1", 20)])).toEqual({ "w1>a:TEE": 10 });
  });
});

describe("proposeReplenishment — un stock rare entre plusieurs boutiques", () => {
  it("chacune à son minimum d'abord : aucune ne fait de réserve pendant qu'une autre est vide", () => {
    expect(sent([short("a"), short("b")], [offer("w1", 9)])).toEqual({
      "w1>a:TEE": 5,
      "w1>b:TEE": 4,
    });
  });

  it("la plus démunie passe devant quand il n'y en a pas pour tous les minimums", () => {
    expect(sent([short("a", { available: 2 }), short("b")], [offer("w1", 5)])).toEqual({
      "w1>b:TEE": 4,
      "w1>a:TEE": 1,
    });
  });

  it("à égalité, le minimum le plus haut, puis l'identifiant, quel que soit l'ordre reçu", () => {
    const shelves = [short("c"), short("b", { minimum: 6 }), short("a")];
    const expected = { "w1>b:TEE": 6, "w1>a:TEE": 3 };
    expect(sent(shelves, [offer("w1", 9)])).toEqual(expected);
    expect(sent([...shelves].reverse(), [offer("w1", 9)])).toEqual(expected);
  });

  it("ne promet jamais deux fois la même pièce, quels que soient les besoins", () => {
    const shelves = ["a", "b", "c", "d"].map((id, index) =>
      short(id, { available: index, minimum: 5, target: 5 + index * 3 }),
    );
    for (let pieces = 0; pieces <= 40; pieces += 1) {
      const offers = [offer("w1", pieces), offer("w2", 7)];
      const { routes } = proposeReplenishment(shelves, offers);
      for (const { warehouseId, pieces: held } of offers) {
        const given = routes
          .filter((route) => route.origin.id === warehouseId)
          .flatMap((route) => route.lines)
          .reduce((sum, line) => sum + line.quantity, 0);
        expect(given).toBeLessThanOrEqual(held);
      }
      for (const shelf of shelves) {
        const lines = routes
          .filter((route) => route.destination.id === shelf.locationId)
          .flatMap((route) => route.lines);
        expect(lines.length).toBeLessThanOrEqual(1);
        expect((lines[0]?.quantity ?? 0) + shelf.available).toBeLessThanOrEqual(shelf.target);
      }
    }
  });

  it("le second besoin regarde ce qu'il reste : il part de l'autre entrepôt", () => {
    expect(sent([short("a"), short("b")], [offer("w1", 6), offer("w2", 5)])).toEqual({
      "w1>a:TEE": 6,
      "w2>b:TEE": 5,
    });
  });

  it("les articles ne se mélangent pas, et une boutique n'a qu'un trajet par entrepôt", () => {
    const { routes } = proposeReplenishment(
      [short("a"), short("a", { sku: "CAP" })],
      [offer("w1", 5), offer("w1", 2, "CAP")],
    );
    expect(routes).toHaveLength(1);
    expect(routes[0]?.lines.map(({ sku, quantity }) => [sku, quantity])).toEqual([
      ["CAP", 2],
      ["TEE", 5],
    ]);
  });
});

describe("proposeReplenishment — l'en-ligne", () => {
  const web = short("o", { locationKind: "online", hostId: "w1" });

  it("se sert chez son entrepôt, par une allocation, même si un autre a plus de pièces", () => {
    const { routes } = proposeReplenishment([web], [offer("w1", 12), offer("w2", 90)]);
    expect(routes).toMatchObject([
      { kind: "allocation", origin: { id: "w1" }, lines: [{ quantity: 10 }] },
    ]);
  });

  it("partage les pièces de son entrepôt avec les boutiques", () => {
    expect(sent([web, short("a")], [offer("w1", 9)])).toEqual({ "w1>a:TEE": 5, "w1>o:TEE": 4 });
  });
});
