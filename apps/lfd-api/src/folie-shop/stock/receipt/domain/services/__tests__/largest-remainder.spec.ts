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

describe("la répartition au plus fort reste, aux bornes", () => {
  it("un total nul ne donne rien, une seule part prend tout", () => {
    expect(splitByLargestRemainder(0n, [3n, 5n])).toEqual([0n, 0n]);
    expect(splitByLargestRemainder(7n, [4n])).toEqual([7n]);
  });

  /** Chaque part est l'entier inférieur ou supérieur de sa proportion, jamais plus loin. */
  it("redonne le total, et chaque part reste à moins d'une unité de sa proportion", () => {
    const shapes: readonly (readonly bigint[])[] = [
      [1n, 1n, 1n],
      [0n, 3n, 0n, 4n],
      [1n, 2n, 3n, 4n, 5n],
      [999_999n, 1n],
    ];
    for (const weights of shapes) {
      const weightSum = sum(weights);
      for (let total = 0n; total <= 40n; total += 1n) {
        const shares = splitByLargestRemainder(total, weights);
        expect(sum(shares)).toBe(total);
        shares.forEach((share, index) => {
          const exact = total * (weights[index] ?? 0n);
          expect(share * weightSum).toBeGreaterThan(exact - weightSum);
          expect(share * weightSum).toBeLessThan(exact + weightSum);
          if (weights[index] === 0n) {
            expect(share).toBe(0n);
          }
        });
      }
    }
  });
});
