import { numberedBeside } from "../table-numbers.js";

const numbers = (staying: readonly number[], entering: readonly number[]) =>
  numberedBeside(
    staying.map((number) => ({ number })),
    entering.map((number) => ({ number })),
  ).map(({ number }) => number);

describe("numéroter des tables qui entrent", () => {
  it("un numéro libre se garde", () => {
    expect(numbers([1, 2], [5, 3])).toEqual([5, 3]);
  });

  it("un numéro pris passe au premier libre après lui, sans voler celui d'une autre qui entre", () => {
    expect(numbers([1, 2], [1, 2, 3])).toEqual([4, 5, 3]);
  });
});
