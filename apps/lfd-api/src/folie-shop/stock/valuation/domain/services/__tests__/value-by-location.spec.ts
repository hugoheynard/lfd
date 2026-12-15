import type { HeldPieces } from "../../ports/stock-holdings.reader.js";
import { locationTotals, valueByLocation } from "../value-by-location.js";

const at = (locationId: string, pieces: number): HeldPieces => ({
  locationId,
  locationName: `Lieu ${locationId}`,
  locationKind: "shop",
  pieces,
});

describe("valueByLocation", () => {
  it.each([
    [100n, [1, 1, 1], [34n, 33n, 33n]],
    [1_000_001n, [7, 2, 1], [700_001n, 200_000n, 100_000n]],
    [1n, [5, 5], [1n, 0n]],
    [0n, [5, 5], [0n, 0n]],
  ])("répartit %s sur %j sans perdre un millicentime", (valueMillicents, pieces, expected) => {
    const held = pieces.map((count, index) => at(String(index), count));
    const shares = valueByLocation({ valueMillicents, held }).map((part) => part.valueMillicents);
    expect(shares).toEqual(expected);
    expect(shares.reduce((sum, share) => sum + share, 0n)).toBe(valueMillicents);
  });
});

describe("locationTotals", () => {
  it("additionne les articles par emplacement, et garde la somme", () => {
    const valued = [
      ...valueByLocation({ valueMillicents: 101n, held: [at("a", 1), at("b", 1)] }),
      ...valueByLocation({ valueMillicents: 7n, held: [at("b", 3)] }),
    ];
    expect(
      locationTotals(valued).map((part) => [part.locationId, part.pieces, part.valueMillicents]),
    ).toEqual([
      ["a", 1, 51n],
      ["b", 4, 57n],
    ]);
  });
});
