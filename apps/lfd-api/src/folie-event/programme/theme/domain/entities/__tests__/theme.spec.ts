import { InvalidLocalizedTextError } from "../../../../../../platform/i18n/localized-text.js";
import { StaleVersionError } from "../../../../shared/domain/programme-errors.js";
import { ArchivedThemeError } from "../../errors/theme-errors.js";
import { Theme } from "../theme.js";

const INPUT = {
  name: "Années 80",
  posterUrl: "https://media.test/80.webp",
  text: { fr: "Disco", en: " " },
};
const declare = () => Theme.declare({ id: "t1", legalEntityId: "arcs" }, INPUT);

describe("Theme", () => {
  it("garde les seules langues remplies ; un texte vide est absent", () => {
    expect(declare().toPersistence().text).toEqual({ fr: "Disco" });
    const bare = Theme.declare(
      { id: "t2", legalEntityId: "arcs" },
      { name: "Nu", posterUrl: " ", text: { fr: "" } },
    );
    expect(bare.toPersistence()).toMatchObject({ posterUrl: null, text: null });
  });

  it("refuse un anglais sans français", () => {
    expect(() => declare().correct({ ...INPUT, text: { en: "Disco" } }, 1)).toThrow(
      InvalidLocalizedTextError,
    );
  });

  it("dit ce qui a changé ; identique, rien", () => {
    const theme = declare();
    expect(theme.correct(INPUT, 1)).toBeNull();
    expect(theme.correct({ ...INPUT, text: null, posterUrl: null }, 1)).toEqual({
      posterUrl: { from: INPUT.posterUrl, to: null },
      text: { from: { fr: "Disco" }, to: null },
    });
    expect(() => theme.correct(INPUT, 1)).toThrow(StaleVersionError);
  });

  it("garde sa couleur quand l'envoi n'en dit rien, et dit son changement", () => {
    const theme = Theme.declare(
      { id: "t3", legalEntityId: "arcs" },
      { ...INPUT, posterColor: "#FF5A2B" },
    );
    expect(theme.toPersistence().posterColor).toBe("#ff5a2b");
    expect(theme.correct(INPUT, 1)).toBeNull();
    expect(theme.correct({ ...INPUT, posterColor: null }, 1)).toEqual({
      posterColor: { from: "#ff5a2b", to: null },
    });
  });

  it("archivé, il ne se modifie plus, mais son affiche suit la médiathèque", () => {
    const theme = declare();
    theme.archive(1);
    expect(() => theme.correct({ ...INPUT, name: "Autre" }, 2)).toThrow(ArchivedThemeError);
    expect(theme.repointPoster("autre", "neuve")).toBe(false);
    expect(theme.repointPoster(INPUT.posterUrl, "neuve")).toBe(true);
    expect(theme.toPersistence()).toMatchObject({
      posterUrl: "neuve",
      status: "archived",
      version: 3,
    });
  });

  it("se copie dans une autre société, en service et à neuf", () => {
    const theme = declare();
    theme.archive(1);
    expect(theme.copyFor({ id: "t9", legalEntityId: "isere" }).toPersistence()).toMatchObject({
      id: "t9",
      legalEntityId: "isere",
      name: "Années 80",
      status: "active",
      version: 1,
    });
  });
});
