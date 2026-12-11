import { nightlyNafBatch } from "../nightly-naf-batch.js";

const IDS = ["a", "b", "c", "d", "e"];

describe("nightlyNafBatch", () => {
  it("prend tout quand tout tient", () => {
    expect(nightlyNafBatch(IDS, 3, 5)).toEqual(IDS);
    expect(nightlyNafBatch([], 3, 5)).toEqual([]);
  });

  it("boucle à la fin de la liste sans en reprendre deux fois la même", () => {
    expect(nightlyNafBatch(IDS, 2, 2)).toEqual(["e", "a"]);
  });

  it("essaie chaque société en quelques nuits, même si aucune ne se résout", () => {
    const tried = [0, 1, 2].flatMap((night) => nightlyNafBatch(IDS, night, 2));
    expect(new Set(tried)).toEqual(new Set(IDS));
  });
});
