import { CollectionOrderNotAPermutationError } from "../../errors/collection-errors.js";
import { collectionOrderOf } from "../collection-order.js";

describe("collectionOrderOf", () => {
  it("rend l'ordre voulu quand c'est une permutation exacte, vide compris", () => {
    expect(collectionOrderOf(["a", "b", "c"], ["c", "a", "b"])).toEqual(["c", "a", "b"]);
    expect(collectionOrderOf([], [])).toEqual([]);
  });

  it("nomme ce qui manque et ce qui est en trop", () => {
    expect(() => collectionOrderOf(["a", "b"], ["a", "z", "z"])).toThrow(
      CollectionOrderNotAPermutationError,
    );
    expect(() => collectionOrderOf(["a", "b"], ["a", "z"])).toThrow(
      /il manque b.*en trop ou en double : z/,
    );
  });

  it("refuse une liste vide pour une collection non vide, et un produit pour une vide", () => {
    expect(() => collectionOrderOf(["a"], [])).toThrow(/il manque a/);
    expect(() => collectionOrderOf([], ["a"])).toThrow(CollectionOrderNotAPermutationError);
  });

  it("refuse un doublon même quand la longueur est la bonne", () => {
    expect(() => collectionOrderOf(["a", "b"], ["a", "a"])).toThrow(
      /il manque b.*en trop ou en double : a/,
    );
  });
});
