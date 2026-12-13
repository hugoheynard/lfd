import { InvalidLocalizedTextError } from "../../../../../../../platform/i18n/localized-text.js";
import {
  ColourNotActiveError,
  ColourNotArchivedError,
  ColourNotFoundError,
  InvalidHexColourError,
} from "../../errors/colour-errors.js";
import { Colour } from "../colour.js";

const black = (): Colour =>
  Colour.declare({ id: "c1", name: { fr: "Noir", en: "Black" }, hex: "#1a1a1a" });

describe("Colour.declare", () => {
  it("déclare une couleur en service, pastille en majuscules", () => {
    const colour = black();

    expect(colour.toPersistence()).toEqual({
      id: "c1",
      name: { fr: "Noir", en: "Black" },
      hex: "#1A1A1A",
      status: "active",
    });
    expect(colour.nameKey).toBe("noir");
  });

  it("refuse un nom vide", () => {
    expect(() => Colour.declare({ id: "c", name: { fr: " " }, hex: "#000000" })).toThrow(
      InvalidLocalizedTextError,
    );
  });

  it("refuse un hex mal formé", () => {
    expect(() => Colour.declare({ id: "c", name: { fr: "Noir" }, hex: "noir" })).toThrow(
      InvalidHexColourError,
    );
  });
});

describe("Colour — renommer, changer la pastille", () => {
  it("renomme, et ne change rien sur le même nom", () => {
    const colour = black();

    expect(colour.rename({ fr: "Noir", en: "Black" })).toBe(false);
    expect(colour.rename({ fr: "Noir charbon" })).toBe(true);
    expect(colour.nameKey).toBe("noir charbon");
  });

  it("refuse un nom vide", () => {
    expect(() => black().rename({ fr: "" })).toThrow(InvalidLocalizedTextError);
  });

  it("change la pastille, et ne change rien sur la même, casse comprise", () => {
    const colour = black();

    expect(colour.changeHex("#1A1A1A")).toBe(false);
    expect(colour.changeHex("#000000")).toBe(true);
    expect(colour.hex).toBe("#000000");
  });

  it("refuse une pastille mal formée", () => {
    expect(() => black().changeHex("#00")).toThrow(InvalidHexColourError);
  });
});

describe("Colour — archiver, restaurer, supprimer", () => {
  it("archive et restaure, sans bouger sur un geste déjà fait", () => {
    const colour = black();

    expect(colour.restore()).toBe(false);
    expect(colour.archive()).toBe(true);
    expect(colour.archive()).toBe(false);
    expect(colour.nameKey).toBe("noir");
    expect(colour.restore()).toBe(true);
  });

  it("refuse de modifier une couleur archivée", () => {
    const colour = black();
    colour.archive();

    expect(() => colour.rename({ fr: "Autre" })).toThrow(ColourNotActiveError);
    expect(() => colour.changeHex("#FFFFFF")).toThrow(ColourNotActiveError);
  });

  it("ne supprime que depuis l'archive, et libère alors le nom", () => {
    const colour = black();

    expect(() => colour.delete()).toThrow(ColourNotArchivedError);
    colour.archive();
    colour.delete();
    expect(colour.status).toBe("deleted");
    expect(colour.nameKey).toBeNull();
    expect(() => colour.restore()).toThrow(ColourNotFoundError);
  });

  it("se relit à l'identique de ce qu'elle a rangé", () => {
    const colour = black();
    colour.archive();

    expect(Colour.rehydrate(colour.toPersistence()).toPersistence()).toEqual(
      colour.toPersistence(),
    );
  });
});

describe("Colour — frontières", () => {
  it("la clé du nom suit le renommage, casse et accents réduits", () => {
    const colour = black();

    colour.rename({ fr: "  ÉCRU " });

    expect(colour.nameKey).toBe("ecru");
    expect(colour.name).toEqual({ fr: "ÉCRU" });
  });

  it("ne traduire que l'anglais est un changement, ne rien changer n'en est pas un", () => {
    const colour = black();

    expect(colour.rename({ fr: "Noir", en: "Black", it: "Nero" })).toBe(true);
    expect(colour.rename({ fr: " Noir", en: "Black ", it: "Nero" })).toBe(false);
  });

  it("vider une traduction la retire, et c'est un changement", () => {
    const colour = black();

    expect(colour.rename({ fr: "Noir", en: "" })).toBe(true);
    expect(colour.name).toEqual({ fr: "Noir" });
  });

  it("un renommage refusé laisse le nom intact", () => {
    const colour = black();

    expect(() => colour.rename({ fr: " ", en: "Black" })).toThrow(InvalidLocalizedTextError);
    expect(colour.name).toEqual({ fr: "Noir", en: "Black" });
  });

  it("une pastille refusée laisse la pastille intacte", () => {
    const colour = black();

    expect(() => colour.changeHex("#FFF")).toThrow(InvalidHexColourError);
    expect(colour.hex).toBe("#1A1A1A");
  });

  it("une couleur supprimée refuse tout geste, par la même erreur", () => {
    const colour = black();
    colour.archive();
    colour.delete();

    expect(() => colour.rename({ fr: "Autre" })).toThrow(ColourNotFoundError);
    expect(() => colour.changeHex("#FFFFFF")).toThrow(ColourNotFoundError);
    expect(() => colour.archive()).toThrow(ColourNotFoundError);
    expect(() => colour.delete()).toThrow(ColourNotFoundError);
  });

  it("restaurer rend la clé du nom, supprimer la libère, archiver la garde", () => {
    const colour = black();

    colour.archive();
    expect(colour.nameKey).toBe("noir");
    colour.delete();
    expect(colour.nameKey).toBeNull();
  });

  it("se relit avec l'italien et le statut supprimé", () => {
    const colour = Colour.declare({ id: "c2", name: { fr: "Rouge", it: "Rosso" }, hex: "#ff0000" });
    colour.archive();
    colour.delete();

    const reread = Colour.rehydrate(colour.toPersistence());

    expect(reread.name).toEqual({ fr: "Rouge", it: "Rosso" });
    expect(reread.status).toBe("deleted");
    expect(reread.nameKey).toBeNull();
  });

  it("refuse de relire une pastille corrompue", () => {
    expect(() =>
      Colour.rehydrate({ id: "c3", name: { fr: "Noir" }, hex: "noir", status: "active" }),
    ).toThrow(InvalidHexColourError);
  });
});
