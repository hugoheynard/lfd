import { ColourNameTakenError } from "../../errors/colour-errors.js";
import { assertColourNameFree, colourNameKey } from "../colour-name.js";

describe("colourNameKey", () => {
  it("réduit le français : sans accents, minuscules, espaces resserrés", () => {
    expect(colourNameKey({ fr: "  Bleu   NUIT " })).toBe("bleu nuit");
    expect(colourNameKey({ fr: "Écru" })).toBe(colourNameKey({ fr: "ecru" }));
  });

  it("ignore les traductions", () => {
    expect(colourNameKey({ fr: "Noir", en: "Black" })).toBe(colourNameKey({ fr: "Noir" }));
  });
});

describe("assertColourNameFree", () => {
  it("laisse passer un nom libre, ou le nom de la couleur elle-même", () => {
    expect(() => assertColourNameFree({ fr: "Noir" }, null, null)).not.toThrow();
    expect(() =>
      assertColourNameFree({ fr: "Noir" }, { id: "c1", status: "active" }, "c1"),
    ).not.toThrow();
  });

  it("refuse un nom porté par une autre couleur en service, et dit de la modifier", () => {
    expect(() =>
      assertColourNameFree({ fr: "Noir" }, { id: "c1", status: "active" }, null),
    ).toThrow("La couleur « Noir » existe déjà : modifiez-la plutôt que d'en créer une autre.");
  });

  it("refuse un nom porté par une couleur archivée, et dit de la restaurer", () => {
    expect(() =>
      assertColourNameFree({ fr: "Noir" }, { id: "c1", status: "archived" }, "c2"),
    ).toThrow(ColourNameTakenError);
    expect(() =>
      assertColourNameFree({ fr: "Noir" }, { id: "c1", status: "archived" }, "c2"),
    ).toThrow(/archivée : restaurez-la/u);
  });
});

describe("colourNameKey — frontières", () => {
  it("confond casse, accents et espaces insécables, sous la même clé", () => {
    const key = colourNameKey({ fr: "Vert d'eau" });

    expect(colourNameKey({ fr: "VERT D'EAU" })).toBe(key);
    expect(colourNameKey({ fr: "Vert d'eau" })).toBe(key);
    expect(colourNameKey({ fr: "\tVert  d'eau\n" })).toBe(key);
  });

  it("distingue deux couleurs que seul un mot sépare", () => {
    expect(colourNameKey({ fr: "Bleu nuit" })).not.toBe(colourNameKey({ fr: "Bleunuit" }));
    expect(colourNameKey({ fr: "Bleu" })).not.toBe(colourNameKey({ fr: "Bleu ciel" }));
  });

  it("garde la même clé en décomposé (NFD) et en composé (NFC)", () => {
    expect(colourNameKey({ fr: "Écru" })).toBe(colourNameKey({ fr: "Écru" }));
  });
});
