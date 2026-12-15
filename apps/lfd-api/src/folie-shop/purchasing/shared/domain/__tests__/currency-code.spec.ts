import { CurrencyCode } from "../currency-code.js";
import { ISO_CURRENCY_EXPONENTS } from "../iso-currencies.js";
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

  it.each(["XYZ", "US", "", "constructor", "toString", "__proto__", "hasOwnProperty", "E UR"])(
    "refuse « %s », dont l'exposant n'est pas connu",
    (value) => {
      expect(() => CurrencyCode.of(value)).toThrow(UnknownCurrencyError);
    },
  );
});

/**
 * Un exposant faux ne casse rien à la compilation : un prix en yens lu avec
 * l'exposant 2 vaut cent fois trop peu. L'ISO 4217 ne connaît ici que trois
 * exposants, et ses devises sans centime sont connues.
 */
describe("la liste des devises", () => {
  const entries = Object.entries(ISO_CURRENCY_EXPONENTS);

  it("range chaque code sous trois lettres majuscules, et le relit à l'identique", () => {
    for (const [code, exponent] of entries) {
      expect(code).toMatch(/^[A-Z]{3}$/);
      expect(CurrencyCode.of(code)).toMatchObject({ code, exponent });
    }
  });

  it("ne donne que les exposants 0, 2 et 3, et garde les devises sans centime à 0", () => {
    expect(entries.filter(([, exponent]) => exponent === 0).map(([code]) => code)).toEqual([
      "JPY",
      "KRW",
      "VND",
    ]);
    expect(entries.filter(([, exponent]) => exponent === 3).map(([code]) => code)).toEqual(["TND"]);
    expect(entries.every(([, exponent]) => [0, 2, 3].includes(exponent))).toBe(true);
  });
});
