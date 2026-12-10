import { InvalidIssuingApplicationError } from "../../errors/invoice-errors.js";
import { IssuingApplication } from "../issuing-application.js";

describe("IssuingApplication", () => {
  it.each(["lafoliecoffee", "a", "shop-2"])("accepte « %s » telle quelle", (raw) => {
    expect(IssuingApplication.of(raw).value).toBe(raw);
  });

  it.each(["", " lafoliecoffee", "LaFolieCoffee", "2shop", "-shop", "la folie", "café"])(
    "refuse « %s »",
    (raw) => {
      expect(() => IssuingApplication.of(raw)).toThrow(InvalidIssuingApplicationError);
    },
  );

  it("nomme la forme attendue et un exemple dans son refus", () => {
    expect(() => IssuingApplication.of("X")).toThrow(/minuscules, par exemple lafoliecoffee/u);
  });

  it("compare par valeur", () => {
    expect(
      IssuingApplication.of("lafoliecoffee").equals(IssuingApplication.of("lafoliecoffee")),
    ).toBe(true);
  });
});
