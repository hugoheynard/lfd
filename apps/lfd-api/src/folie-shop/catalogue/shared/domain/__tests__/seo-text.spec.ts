import { InvalidLocalizedTextError } from "../../../../../platform/i18n/localized-text.js";
import { SEO_DESCRIPTION_MAX_LENGTH, SEO_TITLE_MAX_LENGTH, SeoText } from "../seo-text.js";
import { InvalidSeoTextError } from "../shared-errors.js";

describe("SeoText", () => {
  it("accepte un titre et une description absents", () => {
    const seo = SeoText.of(null, null);

    expect(seo.title).toBeNull();
    expect(seo.description).toBeNull();
    expect(seo.equals(SeoText.EMPTY)).toBe(true);
  });

  it("accepte les bornes exactes, dans chaque langue", () => {
    const seo = SeoText.of(
      { fr: "t".repeat(SEO_TITLE_MAX_LENGTH), en: "e".repeat(SEO_TITLE_MAX_LENGTH) },
      { fr: "d".repeat(SEO_DESCRIPTION_MAX_LENGTH) },
    );

    expect(seo.title?.en).toHaveLength(SEO_TITLE_MAX_LENGTH);
  });

  it("refuse un titre trop long, même dans une traduction", () => {
    expect(() =>
      SeoText.of({ fr: "Mugs", it: "t".repeat(SEO_TITLE_MAX_LENGTH + 1) }, null),
    ).toThrow(InvalidSeoTextError);
  });

  it("refuse une description trop longue, en disant la borne", () => {
    expect(() => SeoText.of(null, { fr: "d".repeat(SEO_DESCRIPTION_MAX_LENGTH + 1) })).toThrow(
      /160 au plus/u,
    );
  });

  it("refuse un titre donné sans français", () => {
    expect(() => SeoText.of({ fr: " ", en: "Mugs" }, null)).toThrow(InvalidLocalizedTextError);
  });

  // 70 passe, 71 refuse — par langue ET par champ : le titre en 71 n'est pas
  // sauvé par la borne de la description (160), ni l'inverse.
  it.each([
    ["titre", "fr", 71],
    ["titre", "en", 71],
    ["titre", "it", 71],
    ["description", "fr", 161],
    ["description", "en", 161],
    ["description", "it", 161],
  ] as const)(
    "refuse le %s en %s à %i caractères, nomme la langue, et accepte un de moins",
    (field, locale, tooLong) => {
      const build = (length: number): SeoText => {
        const text = { fr: "Mugs", [locale]: "x".repeat(length) };
        return field === "titre" ? SeoText.of(text, null) : SeoText.of(null, text);
      };

      expect(() => build(tooLong)).toThrow(
        new RegExp(`\\(${locale}\\) fait ${tooLong} caractères`, "u"),
      );
      expect(build(tooLong - 1)).toBeInstanceOf(SeoText);
    },
  );

  // Une traduction vidée disparaît (jamais de chaîne vide qui compterait pour
  // une langue remplie), et une langue partielle ne retire pas le français.
  it("retire une langue vidée au lieu de la garder en chaîne vide", () => {
    const seo = SeoText.of({ fr: "Mugs", en: "  ", it: "" }, { fr: "Des mugs", it: undefined });

    expect(seo.title).toEqual({ fr: "Mugs" });
    expect(seo.description).toEqual({ fr: "Des mugs" });
    expect(seo.equals(SeoText.of({ fr: "Mugs" }, { fr: "Des mugs" }))).toBe(true);
  });

  it("refuse une description donnée sans français, y compris vide", () => {
    expect(() => SeoText.of(null, { en: "Mugs" })).toThrow(InvalidLocalizedTextError);
    expect(() => SeoText.of(null, { fr: "" })).toThrow(InvalidLocalizedTextError);
  });

  // La borne s'applique à la valeur rognée, comme le reste du texte localisé.
  it("mesure la borne sur le texte rogné", () => {
    expect(
      SeoText.of({ fr: ` ${"t".repeat(SEO_TITLE_MAX_LENGTH)} ` }, null).title?.fr,
    ).toHaveLength(SEO_TITLE_MAX_LENGTH);
  });

  it("distingue un titre posé d'une description posée à l'identique", () => {
    const asTitle = SeoText.of({ fr: "A" }, null);
    const asDescription = SeoText.of(null, { fr: "A" });

    expect(asTitle.equals(asDescription)).toBe(false);
    expect(SeoText.of({ fr: "A" }, { fr: "B" }).equals(SeoText.of({ fr: "A" }, { fr: "C" }))).toBe(
      false,
    );
  });

  it("compare langue par langue", () => {
    expect(SeoText.of({ fr: "A" }, null).equals(SeoText.of({ fr: "A" }, null))).toBe(true);
    expect(SeoText.of({ fr: "A" }, null).equals(SeoText.of({ fr: "A", en: "A" }, null))).toBe(
      false,
    );
    expect(SeoText.of({ fr: "A" }, null).equals(SeoText.EMPTY)).toBe(false);
  });
});
