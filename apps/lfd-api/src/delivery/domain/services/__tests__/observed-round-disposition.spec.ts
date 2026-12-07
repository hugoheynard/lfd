import { observedRoundDispositionOf } from "../observed-round-disposition.js";

describe("observedRoundDispositionOf — ce que le constat fait d'une tournée", () => {
  const today = "2030-03-12";

  it.each([
    ["partie, d'un jour passé", true, "2030-03-11", "close"],
    ["partie, du jour", true, today, "close"],
    ["jamais partie, d'un jour passé", false, "2030-03-11", "remove"],
    ["jamais partie, du jour", false, today, "leave"],
    ["à venir", false, "2030-03-13", "leave"],
  ] as const)("%s → %s", (_, departed, day, expected) => {
    expect(observedRoundDispositionOf(departed, day, today)).toBe(expected);
  });
});
