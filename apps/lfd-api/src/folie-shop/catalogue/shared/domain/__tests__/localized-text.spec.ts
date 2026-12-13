import { InvalidLocalizedTextError } from "../../../../../platform/i18n/localized-text.js";
import { localizedText, sameLocalized } from "../localized-text.js";

describe("le texte traduisible du catalogue Folie Shop", () => {
  it("garde le français et les traductions renseignées, rognées", () => {
    expect(localizedText("nom", { fr: "  Noir ", en: "Black", it: " " })).toEqual({
      fr: "Noir",
      en: "Black",
    });
  });

  it("refuse un texte sans français", () => {
    expect(() => localizedText("nom", { en: "Black" })).toThrow(InvalidLocalizedTextError);
  });

  it("refuse un français blanc", () => {
    expect(() => localizedText("nom", { fr: "   " })).toThrow(InvalidLocalizedTextError);
  });

  it("compare deux textes langue par langue", () => {
    expect(sameLocalized({ fr: "Noir" }, { fr: "Noir" })).toBe(true);
    expect(sameLocalized({ fr: "Noir" }, { fr: "Noir", en: "Black" })).toBe(false);
  });
});

describe("le texte traduisible — les trois états d'une langue, et les langues hors liste", () => {
  it("une traduction vidée disparaît : ni chaîne vide, ni clé à undefined", () => {
    const text = localizedText("nom", { fr: "Noir", en: "", it: undefined });

    expect(text).toEqual({ fr: "Noir" });
    expect(Object.keys(text)).toEqual(["fr"]);
  });

  it("garde l'italien : aucune langue de la liste n'est nommée à la main", () => {
    expect(localizedText("nom", { fr: "Noir", it: "Nero" })).toEqual({ fr: "Noir", it: "Nero" });
  });

  it("jette une langue hors de la liste au lieu de la ranger", () => {
    const text = localizedText("nom", { fr: "Noir", de: "Schwarz" } as { fr: string });

    expect(text).toEqual({ fr: "Noir" });
  });

  it("une traduction sans français est refusée, même complète par ailleurs", () => {
    expect(() => localizedText("nom", { fr: undefined, en: "Black", it: "Nero" })).toThrow(
      InvalidLocalizedTextError,
    );
  });

  it("une traduction vidée n'est pas la même chose qu'une traduction posée", () => {
    expect(sameLocalized({ fr: "Noir", en: "Black" }, { fr: "Noir" })).toBe(false);
    expect(sameLocalized({ fr: "Noir", it: "Nero" }, { fr: "Noir", en: "Nero" })).toBe(false);
  });
});
