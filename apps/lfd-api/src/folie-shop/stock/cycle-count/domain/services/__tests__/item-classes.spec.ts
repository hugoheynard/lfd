import { itemClasses } from "../item-classes.js";

const classesOf = (costs: Readonly<Record<string, bigint>>) =>
  Object.fromEntries(
    itemClasses(Object.entries(costs).map(([sku, costMillicents]) => ({ sku, costMillicents }))),
  );

describe("itemClasses — la part des ventes en coût", () => {
  it("A jusqu'à 80 %, B jusqu'à 95 %, C ensuite", () => {
    expect(classesOf({ P: 50n, Q: 30n, R: 10n, S: 5n, T: 5n })).toEqual({
      ...{ P: "A", Q: "A" },
      ...{ R: "B", S: "B", T: "C" },
    });
  });

  it("un seul article qui fait tout est un A, pas un C", () => {
    expect(classesOf({ P: 1n })).toEqual({ P: "A" });
  });

  it("un article sans coût connu, ou qui ne s'est pas vendu, n'a pas d'entrée : c'est un C", () => {
    expect(classesOf({ P: 10n, Q: 0n })).toEqual({ P: "A" });
    expect(itemClasses([])).toEqual(new Map());
  });

  it("à égalité, l'ordre des SKU tranche : le même classement à chaque lecture", () => {
    const tied = { S: 20n, R: 20n, Q: 20n, P: 20n, T: 20n };
    expect(classesOf(tied)).toEqual({ P: "A", Q: "A", R: "A", S: "A", T: "B" });
  });
});
