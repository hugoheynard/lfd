import { InvalidCountryCodeError, InvalidRecycledShareError } from "../../errors/garment-errors.js";
import { ISO_COUNTRIES } from "../iso-countries.js";
import { CountryCode, Traceability, type TraceabilityInput } from "../traceability.js";

const EMPTY: TraceabilityInput = {
  weavingCountry: null,
  dyeingCountry: null,
  makingCountry: null,
  recycledPercent: null,
};

describe("ISO_COUNTRIES", () => {
  it("compte les 249 codes attribués, tous en deux majuscules", () => {
    const codes = Object.keys(ISO_COUNTRIES);

    expect(codes).toHaveLength(249);
    expect(codes.every((code) => /^[A-Z]{2}$/u.test(code))).toBe(true);
    expect(Object.values(ISO_COUNTRIES).every((name) => name.trim().length > 0)).toBe(true);
  });
});

describe("CountryCode", () => {
  it("remet la saisie en majuscules et ôte les blancs", () => {
    expect(CountryCode.of("pays", " fr ").value).toBe("FR");
    expect(CountryCode.of("pays", "pt").name).toBe(ISO_COUNTRIES["PT"]);
    expect(CountryCode.of("pays", "fr").equals(CountryCode.of("pays", "FR"))).toBe(true);
  });

  // Une forme juste ne suffit pas : ces codes sont réservés ou transitoires,
  // la norme ne les attribue pas (`XX` a la forme et n'est à personne).
  it.each(["XK", "EU", "UK", "XX", "AA", "ZZ"])("refuse %p, qui n'est pas attribué", (code) => {
    expect(() => CountryCode.of("pays de confection", code)).toThrow(InvalidCountryCodeError);
  });

  it("accepte GB, le code du Royaume-Uni", () => {
    expect(CountryCode.of("pays", "GB").value).toBe("GB");
  });

  it.each(["", " ", "F", "FRA", "F R", "1F", "constructor", "__proto__"])("refuse %p", (code) => {
    expect(() => CountryCode.of("pays", code)).toThrow(InvalidCountryCodeError);
  });

  it("nomme le champ fautif dans le refus", () => {
    expect(() => CountryCode.of("pays de teinture ou d'impression", "UK")).toThrow(
      "pays de teinture ou d'impression",
    );
  });
});

describe("Traceability", () => {
  it("rend null quand tous les champs sont vides, blancs compris", () => {
    expect(Traceability.of(EMPTY)).toBeNull();
    expect(Traceability.of({ ...EMPTY, weavingCountry: "  ", makingCountry: "" })).toBeNull();
  });

  // 0 % recyclé est une affirmation (« rien de recyclé »), pas une absence :
  // le confondre avec `null` ferait disparaître la déclaration.
  it("distingue 0 % recyclé (dit) de rien (non dit)", () => {
    const zero = Traceability.of({ ...EMPTY, recycledPercent: 0 });

    expect(zero).not.toBeNull();
    expect(zero?.recycledPercent).toBe(0);
    expect(zero?.equals(Traceability.of({ ...EMPTY, makingCountry: "FR" }) as Traceability)).toBe(
      false,
    );
  });

  it.each([0, 1, 100])("accepte %i %% recyclé, bornes comprises", (percent) => {
    expect(Traceability.of({ ...EMPTY, recycledPercent: percent })?.recycledPercent).toBe(percent);
  });

  it.each([-1, 101, 50.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "refuse une part recyclée de %p",
    (percent) => {
      expect(() => Traceability.of({ ...EMPTY, recycledPercent: percent })).toThrow(
        InvalidRecycledShareError,
      );
    },
  );

  it("refuse un pays inconnu même si les autres champs sont justes", () => {
    expect(() => Traceability.of({ ...EMPTY, weavingCountry: "PT", makingCountry: "UK" })).toThrow(
      InvalidCountryCodeError,
    );
  });

  it("deux saisies qui ne diffèrent que par la casse sont égales", () => {
    const a = Traceability.of({ ...EMPTY, weavingCountry: "pt", recycledPercent: 10 });
    const b = Traceability.of({ ...EMPTY, weavingCountry: "PT", recycledPercent: 10 });

    expect(a?.equals(b as Traceability)).toBe(true);
  });

  it("le même pays posé sur un autre champ n'est pas la même traçabilité", () => {
    const weaving = Traceability.of({ ...EMPTY, weavingCountry: "PT" });
    const making = Traceability.of({ ...EMPTY, makingCountry: "PT" });

    expect(weaving?.equals(making as Traceability)).toBe(false);
  });
});
