import { PackageDimensions, Parcel } from "../parcel.js";
import { InvalidParcelError } from "../shared-errors.js";

const TEE = { lengthMm: 300, widthMm: 250, heightMm: 20, weightGrams: 180 };

describe("PackageDimensions", () => {
  it("accepte des millimètres entiers positifs", () => {
    expect(PackageDimensions.of(1, 2, 3)).toMatchObject({ lengthMm: 1, widthMm: 2, heightMm: 3 });
  });

  it.each([
    [0, 1, 1],
    [1, -1, 1],
    [1, 1, 2.5],
    [Number.NaN, 1, 1],
  ])("refuse %p × %p × %p", (l, w, h) => {
    expect(() => PackageDimensions.of(l, w, h)).toThrow(InvalidParcelError);
  });
});

describe("PackageDimensions — chaque dimension est gardée séparément", () => {
  it.each([
    ["la longueur", [0, 1, 1]],
    ["la largeur", [1, 0, 1]],
    ["la hauteur", [1, 1, 0]],
    ["la longueur", [-0, 1, 1]],
    ["la largeur", [1, Number.POSITIVE_INFINITY, 1]],
    ["la hauteur", [1, 1, 0.1]],
  ] as const)("nomme %s quand elle vaut une valeur interdite", (field, [l, w, h]) => {
    expect(() => PackageDimensions.of(l, w, h)).toThrow(new RegExp(`${field} vaut`, "u"));
  });

  it("accepte un millimètre, la plus petite dimension permise", () => {
    expect(PackageDimensions.of(1, 1, 1).equals(PackageDimensions.of(1, 1, 1))).toBe(true);
    expect(PackageDimensions.of(1, 1, 1).equals(PackageDimensions.of(1, 1, 2))).toBe(false);
  });
});

describe("Parcel", () => {
  it("porte les dimensions et le poids", () => {
    const parcel = Parcel.of(TEE);

    expect(parcel.weightGrams).toBe(180);
    expect(parcel.equals(Parcel.of(TEE))).toBe(true);
    expect(parcel.equals(Parcel.of({ ...TEE, weightGrams: 181 }))).toBe(false);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -0])("refuse un poids de %p g", (weightGrams) => {
    expect(() => Parcel.of({ ...TEE, weightGrams })).toThrow(InvalidParcelError);
  });

  it("accepte un gramme, et refuse une dimension invalide même avec un poids valide", () => {
    expect(Parcel.of({ ...TEE, weightGrams: 1 }).weightGrams).toBe(1);
    expect(() => Parcel.of({ ...TEE, heightMm: 0 })).toThrow(/la hauteur vaut/u);
  });

  it.each([0, -5, 12.5])("refuse un poids de %p g, en nommant le poids", (weightGrams) => {
    expect(() => Parcel.of({ ...TEE, weightGrams })).toThrow(/le poids vaut/u);
  });
});
