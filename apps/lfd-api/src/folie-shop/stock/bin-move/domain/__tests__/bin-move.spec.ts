import { binMovePosting, SameBinError } from "../bin-move.js";

describe("binMovePosting", () => {
  it("range chaque ligne dans le même emplacement, d'une adresse à l'autre", () => {
    expect(
      binMovePosting("w", [
        { sku: "TEE", fromBinId: "a", toBinId: "b", quantity: 2 },
        { sku: "CAP", fromBinId: "b", toBinId: "a", quantity: 1 },
      ]),
    ).toEqual([
      {
        kind: "move",
        reason: "bin_move",
        itemRef: "TEE",
        quantity: 2,
        from: { locationId: "w", binId: "a" },
        to: { locationId: "w", binId: "b" },
      },
      {
        kind: "move",
        reason: "bin_move",
        itemRef: "CAP",
        quantity: 1,
        from: { locationId: "w", binId: "b" },
        to: { locationId: "w", binId: "a" },
      },
    ]);
  });

  it("une seule ligne qui ne bouge pas refuse tout le lot, et nomme son SKU", () => {
    const lines = [
      { sku: "TEE", fromBinId: "a", toBinId: "b", quantity: 2 },
      { sku: "CAP", fromBinId: "b", toBinId: "b", quantity: 1 },
    ];
    expect(() => binMovePosting("w", lines)).toThrow(SameBinError);
    expect(() => binMovePosting("w", lines)).toThrow(/« CAP »/u);
  });

  it("sans ligne, ne range rien", () => {
    expect(binMovePosting("w", [])).toEqual([]);
  });
});
