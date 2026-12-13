import { STORED_INTEGER_MAX } from "../../../../shared/domain/stored-integer.js";
import { InvalidPriceError } from "../../errors/variant-errors.js";
import { priceCents } from "../price.js";

describe("priceCents", () => {
  it.each([0, 1, 2500, STORED_INTEGER_MAX])("accepte %d centimes", (value) => {
    expect(priceCents(value)).toBe(value);
  });

  it.each([-1, 0.5, STORED_INTEGER_MAX + 1, Number.NaN, Infinity, -Infinity, 1e21])(
    "refuse %d",
    (value) => {
      expect(() => priceCents(value)).toThrow(InvalidPriceError);
    },
  );
});
