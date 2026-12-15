import { incomingSupplies, type OrderedPieces, type ShippedPieces } from "../incoming-supply.js";

const ordered = (ordered: number, shipped: number, sku = "MUG"): OrderedPieces => ({
  sku,
  order: { id: "po-1", reference: "PO-1", warehouseId: "wh-1", estimatedArrivalOn: "2000-03-01" },
  ordered,
  shipped,
});

const shipped = (
  pieces: number,
  dates: Partial<ShippedPieces["shipment"]> = {},
  orderEstimatedArrivalOn = "2000-03-01",
): ShippedPieces => ({
  sku: "MUG",
  pieces,
  shipment: {
    id: "sh-1",
    reference: "MSKU-1",
    warehouseId: "wh-2",
    expectedArrivalOn: null,
    arrivedOn: null,
    ...dates,
  },
  orderEstimatedArrivalOn,
});

describe("incomingSupplies", () => {
  it("partage la commande entre son reste et le conteneur, chacun vers son entrepôt", () => {
    const supplies = incomingSupplies(
      [ordered(100, 40)],
      [shipped(40, { expectedArrivalOn: "2000-02-01" })],
    );
    expect(
      supplies.map((supply) => [
        supply.source.kind,
        supply.warehouseId,
        supply.pieces,
        supply.expectedOn,
      ]),
    ).toEqual([
      ["shipment", "wh-2", 40, "2000-02-01"],
      ["order", "wh-1", 60, "2000-03-01"],
    ]);
  });

  it("oublie une commande toute en conteneur, et ne descend jamais sous zéro", () => {
    expect(incomingSupplies([ordered(40, 40), ordered(1, 2, "TEE")], [])).toEqual([]);
  });

  it("date un conteneur par son arrivée, sinon sa prévision, sinon sa commande", () => {
    const dateOf = (line: ShippedPieces) => incomingSupplies([], [line])[0]?.expectedOn;
    expect(dateOf(shipped(1, { expectedArrivalOn: "2000-02-01", arrivedOn: "2000-02-03" }))).toBe(
      "2000-02-03",
    );
    expect(dateOf(shipped(1, { expectedArrivalOn: "2000-02-01" }))).toBe("2000-02-01");
    expect(dateOf(shipped(1))).toBe("2000-03-01");
  });

  it("additionne deux commandes du même SKU, à la plus tardive de leurs dates", () => {
    expect(
      incomingSupplies([], [shipped(10, {}, "2000-03-05"), shipped(5, {}, "2000-03-01")]),
    ).toMatchObject([{ pieces: 15, expectedOn: "2000-03-05" }]);
  });
});
