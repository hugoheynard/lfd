import { pickingStops } from "../picking-list.js";

const at = (binCode: string, sku: string, quantity: number) => ({
  sku,
  locationId: "w",
  binId: `b-${binCode}`,
  binCode,
  quantity,
});
const line = (sku: string, quantity: number) => ({
  sku,
  quantity,
  received: null,
  lost: null,
  lossReason: null,
});

describe("pickingStops", () => {
  it("vide les adresses dans l'ordre de leur code, triées par adresse puis SKU", () => {
    const stops = pickingStops(
      { lines: [line("TEE", 5), line("CAP", 1)], picks: [] },
      [at("B-1", "TEE", 9), at("A-1", "TEE", 2), at("B-1", "CAP", 4)],
      [],
    );
    expect(stops.map((stop) => [stop.binCode, stop.sku, stop.toPick])).toEqual([
      ["A-1", "TEE", 2],
      ["B-1", "CAP", 1],
      ["B-1", "TEE", 3],
    ]);
  });

  it("ne propose que le reste, sans les pièces déjà prises par ce transfert ni un autre", () => {
    const stops = pickingStops(
      { lines: [line("TEE", 4)], picks: [{ binId: "b-A-1", sku: "TEE", quantity: 1 }] },
      [at("A-1", "TEE", 3), at("B-1", "TEE", 9)],
      [{ binId: "b-A-1", sku: "TEE", quantity: 1 }],
    );
    expect(stops).toMatchObject([
      { binCode: "A-1", picked: 1, toPick: 1 },
      { binCode: "B-1", picked: 0, toPick: 2 },
    ]);
  });

  it("montre ce qui est noté pris à une adresse qui ne tient plus le SKU", () => {
    const stops = pickingStops(
      { lines: [line("TEE", 1)], picks: [{ binId: "gone", sku: "TEE", quantity: 1 }] },
      [],
      [],
    );
    expect(stops).toEqual([{ binId: "gone", binCode: null, sku: "TEE", picked: 1, toPick: 0 }]);
  });
});
