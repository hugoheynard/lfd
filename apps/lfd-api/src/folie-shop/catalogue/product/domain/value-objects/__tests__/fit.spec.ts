import { adultChart } from "../../entities/__tests__/product-fixtures.js";
import {
  InvalidFitError,
  InvalidModelHeightError,
  ModelSizeNotUsableError,
} from "../../errors/garment-errors.js";
import { fitOf, ModelWearing } from "../fit.js";

describe("fitOf", () => {
  it("rend une coupe de la liste, refuse le reste", () => {
    expect(fitOf("oversized")).toBe("oversized");
    expect(() => fitOf("slim")).toThrow(InvalidFitError);
  });
});

describe("ModelWearing", () => {
  it("porte une taille encore proposée de la grille du produit", () => {
    const wearing = ModelWearing.of("size-M", 185, adultChart());

    expect(wearing.sizeId).toBe("size-M");
    expect(wearing.heightCm).toBe(185);
    expect(wearing.equals(ModelWearing.rehydrate("size-M", 185))).toBe(true);
  });

  it("refuse une taille retirée de la grille, en la nommant par son code", () => {
    expect(() => ModelWearing.of("size-M", 185, adultChart(["M"]))).toThrow(
      "La taille M est retirée",
    );
  });

  it("refuse une taille hors de la grille, et un produit sans grille", () => {
    expect(() => ModelWearing.of("size-XXL", 185, adultChart())).toThrow(ModelSizeNotUsableError);
    expect(() => ModelWearing.of("size-M", 185, null)).toThrow("n'a pas de grille de tailles");
  });

  it.each([99, 231, 180.5])("refuse une hauteur de %p cm", (height) => {
    expect(() => ModelWearing.of("size-M", height, adultChart())).toThrow(InvalidModelHeightError);
  });

  it("accepte les deux bornes", () => {
    expect(ModelWearing.of("size-S", 100, adultChart()).heightCm).toBe(100);
    expect(ModelWearing.of("size-S", 230, adultChart()).heightCm).toBe(230);
  });

  it.each([0, -170, Number.NaN, Number.POSITIVE_INFINITY, 1000])(
    "refuse une hauteur de %p cm",
    (height) => {
      expect(() => ModelWearing.of("size-M", height, adultChart())).toThrow(
        InvalidModelHeightError,
      );
      expect(() => ModelWearing.rehydrate("size-M", height)).toThrow(InvalidModelHeightError);
    },
  );

  it("juge la taille avant la hauteur : une taille retirée est refusée même à hauteur juste", () => {
    expect(() => ModelWearing.of("size-M", 185, adultChart(["M"]))).toThrow(
      ModelSizeNotUsableError,
    );
  });

  it("relit une taille retirée depuis la pose : la grille retouchée n'efface pas le mannequin", () => {
    expect(ModelWearing.rehydrate("size-M", 185).sizeId).toBe("size-M");
  });

  it("deux mannequins qui diffèrent par la taille ou par la hauteur ne sont pas égaux", () => {
    const base = ModelWearing.rehydrate("size-M", 185);

    expect(base.equals(ModelWearing.rehydrate("size-L", 185))).toBe(false);
    expect(base.equals(ModelWearing.rehydrate("size-M", 184))).toBe(false);
  });

  it.each(["", "Fitted", " fitted", "oversize"])("refuse la coupe %p", (code) => {
    expect(() => fitOf(code)).toThrow(InvalidFitError);
  });
});
