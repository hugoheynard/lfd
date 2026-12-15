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

describe("incomingSupplies : tri, fusion, zéro", () => {
  const source = (supply: { source: { kind: string; reference: string } }) => [
    supply.source.kind,
    supply.source.reference,
  ];

  // Un tri sur une seule colonne rendrait un ordre différent d'un appel à l'autre
  // dès que deux arrivées tombent le même jour.
  it("départage deux arrivées du même jour par SKU, puis par référence, quel que soit l'ordre reçu", () => {
    const line = (sku: string, reference: string): ShippedPieces => ({
      ...shipped(1, { id: reference, reference }),
      sku,
    });
    const input = [line("MUG", "B"), line("TEE", "A"), line("MUG", "A")];
    const expected = [
      ["shipment", "A"],
      ["shipment", "B"],
      ["shipment", "A"],
    ];
    expect(incomingSupplies([], input).map(source)).toEqual(expected);
    expect(incomingSupplies([], [...input].reverse()).map(source)).toEqual(expected);
    expect(incomingSupplies([], input).map(({ sku }) => sku)).toEqual(["MUG", "MUG", "TEE"]);
  });

  it("un conteneur sans pièce n'est pas de l'à venir", () => {
    expect(incomingSupplies([], [shipped(0)])).toEqual([]);
  });

  it("deux commandes d'un même SKU restent deux lignes, une par commande", () => {
    const second: OrderedPieces = {
      ...ordered(30, 0),
      order: { ...ordered(30, 0).order, id: "po-2", reference: "PO-2" },
    };
    expect(incomingSupplies([ordered(10, 0), second], []).map((supply) => supply.pieces)).toEqual([
      10, 30,
    ]);
  });

  it("une arrivée constatée l'emporte sur une prévision, même plus lointaine", () => {
    const [supply] = incomingSupplies(
      [],
      [shipped(1, { expectedArrivalOn: "2000-02-01", arrivedOn: "2000-03-09" })],
    );
    expect(supply?.expectedOn).toBe("2000-03-09");
  });

  it("le reste d'une commande part vers l'entrepôt de la commande, pas celui du conteneur", () => {
    const supplies = incomingSupplies([ordered(100, 40)], [shipped(40)]);
    const byKind = Object.fromEntries(
      supplies.map((supply) => [supply.source.kind, supply.warehouseId]),
    );
    expect(byKind).toEqual({ order: "wh-1", shipment: "wh-2" });
  });
});
