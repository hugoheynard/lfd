import { splitByLine } from "../split-by-line.js";

describe("splitByLine — des centimes répartis par ligne", () => {
  it("donne le centime d'une remise de 1 c sur trois lignes égales à la première", () => {
    expect(splitByLine(1, [100, 100, 100])).toEqual([1, 0, 0]);
  });

  it("donne le reste à la ligne de plus fort reste, pas à la première", () => {
    // 10 × 1/4 = 2,5 ; 10 × 3/4 = 7,5 : égalité, la première l'emporte.
    expect(splitByLine(10, [1, 3])).toEqual([3, 7]);
    // 2 × 1/3 = 0,67 ; 2 × 2/3 = 1,33 : la première a le plus fort reste.
    expect(splitByLine(2, [100, 200])).toEqual([1, 1]);
  });

  it("garde la somme exacte et ne donne rien à un poids nul", () => {
    const parts = splitByLine(101, [0, 333, 667]);
    expect(parts[0]).toBe(0);
    expect(parts.reduce((total, part) => total + part, 0)).toBe(101);
  });

  it("ne répartit rien sans poids", () => {
    expect(splitByLine(5, [0, 0])).toEqual([0, 0]);
  });
});
