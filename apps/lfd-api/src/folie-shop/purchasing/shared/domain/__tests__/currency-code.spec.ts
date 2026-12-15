import { CurrencyCode } from "../currency-code.js";
import { UnknownCurrencyError } from "../purchasing-shared-errors.js";

describe("CurrencyCode", () => {
  it("porte l'exposant ISO 4217 de la devise", () => {
    expect(CurrencyCode.of("USD")).toMatchObject({ code: "USD", exponent: 2 });
    expect(CurrencyCode.of("JPY")).toMatchObject({ code: "JPY", exponent: 0 });
    expect(CurrencyCode.of("TND")).toMatchObject({ code: "TND", exponent: 3 });
  });

  it("lit un code saisi en minuscules, avec des espaces", () => {
    expect(CurrencyCode.of(" cny ").code).toBe("CNY");
  });

  it.each(["XYZ", "US", "", "constructor", "toString"])(
    "refuse « %s », dont l'exposant n'est pas connu",
    (value) => {
      expect(() => CurrencyCode.of(value)).toThrow(UnknownCurrencyError);
    },
  );
});
