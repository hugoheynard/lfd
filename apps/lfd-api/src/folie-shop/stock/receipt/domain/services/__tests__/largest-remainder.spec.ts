import { splitByLargestRemainder } from "../largest-remainder.js";

const sum = (parts: readonly bigint[]) => parts.reduce((acc, part) => acc + part, 0n);

describe("la répartition au plus fort reste", () => {
  it("donne les unités qui manquent aux plus forts restes", () => {
    // 100 sur 1/3/3 : 14,28 — 42,85 — 42,85 ; les deux restes de 0,85 gagnent.
    expect(splitByLargestRemainder(100n, [1n, 3n, 3n])).toEqual([14n, 43n, 43n]);
  });

  it("à restes égaux, sert le premier de la liste", () => {
    expect(splitByLargestRemainder(100n, [1n, 1n, 1n])).toEqual([34n, 33n, 33n]);
    expect(splitByLargestRemainder(101n, [1n, 1n, 1n])).toEqual([34n, 34n, 33n]);
  });

  it("redonne exactement le total, pour des montants au-delà de 2⁵³", () => {
    const weights = [7n, 0n, 11n, 13n, 17n, 1n, 999_999_999_999n];
    for (const total of [0n, 1n, 2n, 5n, 99_999n, 9_007_199_254_740_993n, 10n ** 20n + 7n]) {
      const parts = splitByLargestRemainder(total, weights);
      expect(sum(parts)).toBe(total);
      expect(parts.every((part) => part >= 0n)).toBe(true);
    }
  });

  it("ne donne rien à un poids nul, et rien du tout sans poids", () => {
    expect(splitByLargestRemainder(10n, [0n, 3n])).toEqual([0n, 10n]);
    expect(splitByLargestRemainder(10n, [0n, 0n])).toEqual([0n, 0n]);
    expect(splitByLargestRemainder(10n, [])).toEqual([]);
  });
});
