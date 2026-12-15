import { priceLimitOf } from "../prisma-order-line-price-limits.reader.js";

/** « Inconnue » n'est pas « aucune » (`plan-geste-sur-le-bon.md`, § 2.2). */
describe("priceLimitOf — la limite figée d'une ligne", () => {
  const FLOOR = {
    tier: "hard",
    floorMillicents: 57_000,
    observedVolumeRatioBp: null,
    quantityMet: true,
    volumeMet: true,
  };

  it.each([
    ["sans trace de prix", { pricingSteps: null, pricingFloor: null }, { kind: "unknown" }],
    [
      "tracée sans limite",
      { pricingSteps: [], pricingFloor: null },
      { kind: "known", lowestUnitMillicents: null },
    ],
    [
      "tracée avec sa limite",
      { pricingSteps: [], pricingFloor: FLOOR },
      { kind: "known", lowestUnitMillicents: 57_000 },
    ],
    [
      "🔴 une limite illisible n'est pas une absence de limite",
      { pricingSteps: [], pricingFloor: { tier: "?" } },
      { kind: "unknown" },
    ],
  ])("%s", (_case, row, expected) => {
    expect(priceLimitOf(row)).toEqual(expected);
  });
});
