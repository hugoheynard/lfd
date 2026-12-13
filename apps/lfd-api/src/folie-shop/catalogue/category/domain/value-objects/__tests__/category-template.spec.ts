import { InvalidParcelError } from "../../../../shared/domain/shared-errors.js";
import { InvalidCategoryTemplateError } from "../../errors/category-errors.js";
import { CategoryTemplate } from "../category-template.js";

const NO_PARCEL = { requiresComposition: false, defaultParcel: null } as const;

describe("CategoryTemplate", () => {
  it("range les axes dans l'ordre canonique, sans doublon", () => {
    const template = CategoryTemplate.of({
      ...NO_PARCEL,
      requiredAxes: ["format", "size", "colour", "size"],
    });

    expect(template.requiredAxes).toEqual(["size", "colour", "format"]);
  });

  it("accepte un gabarit qui n'exige rien (un goodie)", () => {
    const template = CategoryTemplate.of({ ...NO_PARCEL, requiredAxes: [] });

    expect(template.requiredAxes).toEqual([]);
    expect(template.defaultParcel).toBeNull();
  });

  it("refuse un axe qui n'en est pas un, en disant lesquels existent", () => {
    expect(() => CategoryTemplate.of({ ...NO_PARCEL, requiredAxes: ["size", "taille"] })).toThrow(
      InvalidCategoryTemplateError,
    );
    expect(() => CategoryTemplate.of({ ...NO_PARCEL, requiredAxes: ["Size"] })).toThrow(
      /« size » \(taille\), « colour » \(couleur\) ou « format »/u,
    );
  });

  it("refuse un colis par défaut mal décrit", () => {
    expect(() =>
      CategoryTemplate.of({
        requiredAxes: [],
        requiresComposition: false,
        defaultParcel: { lengthMm: 100, widthMm: 100, heightMm: 0, weightGrams: 350 },
      }),
    ).toThrow(InvalidParcelError);
  });

  // Un axe inconnu est refusé même noyé parmi des axes valides, et aucun axe
  // n'est « reconnu » par approximation (casse, blanc, vide).
  it.each(["", " size", "SIZE", "sizes", "couleur"])("refuse l'axe « %s »", (axis) => {
    expect(() =>
      CategoryTemplate.of({ ...NO_PARCEL, requiredAxes: ["size", axis, "colour"] }),
    ).toThrow(InvalidCategoryTemplateError);
  });

  it("garde les trois axes dans l'ordre canonique, quel que soit l'ordre saisi", () => {
    const template = CategoryTemplate.of({
      ...NO_PARCEL,
      requiredAxes: ["format", "colour", "size", "format", "colour"],
    });

    expect(template.requiredAxes).toEqual(["size", "colour", "format"]);
  });

  it("refuse chacun des champs du colis par défaut, y compris un poids nul", () => {
    const parcel = { lengthMm: 100, widthMm: 100, heightMm: 100, weightGrams: 100 };
    for (const broken of [
      { ...parcel, weightGrams: 0 },
      { ...parcel, lengthMm: -1 },
      { ...parcel, widthMm: 1.5 },
      { ...parcel, weightGrams: Number.NaN },
    ]) {
      expect(() =>
        CategoryTemplate.of({
          requiredAxes: [],
          requiresComposition: false,
          defaultParcel: broken,
        }),
      ).toThrow(InvalidParcelError);
    }
  });

  it("distingue deux gabarits qui ne diffèrent que par un axe ou un champ du colis", () => {
    const parcel = { lengthMm: 100, widthMm: 100, heightMm: 120, weightGrams: 350 };
    const base = CategoryTemplate.of({
      requiredAxes: ["size"],
      requiresComposition: false,
      defaultParcel: parcel,
    });

    expect(base.equals(CategoryTemplate.of({ ...base.toInput(), requiredAxes: ["colour"] }))).toBe(
      false,
    );
    expect(base.equals(CategoryTemplate.of({ ...base.toInput(), requiredAxes: [] }))).toBe(false);
    expect(
      base.equals(
        CategoryTemplate.of({ ...base.toInput(), defaultParcel: { ...parcel, weightGrams: 351 } }),
      ),
    ).toBe(false);
    // Deux gabarits sans colis restent égaux : `null` n'est pas « différent de lui-même ».
    const bare = CategoryTemplate.of({ ...NO_PARCEL, requiredAxes: [] });
    expect(bare.equals(CategoryTemplate.of({ ...NO_PARCEL, requiredAxes: [] }))).toBe(true);
  });

  it("dit l'égalité de deux saisies du même gabarit", () => {
    const parcel = { lengthMm: 100, widthMm: 100, heightMm: 120, weightGrams: 350 };
    const a = CategoryTemplate.of({
      requiredAxes: ["colour", "size"],
      requiresComposition: true,
      defaultParcel: parcel,
    });
    const b = CategoryTemplate.of({
      requiredAxes: ["size", "colour"],
      requiresComposition: true,
      defaultParcel: { ...parcel },
    });

    expect(a.equals(b)).toBe(true);
    expect(a.equals(CategoryTemplate.of(a.toInput()))).toBe(true);
    expect(a.equals(CategoryTemplate.of({ ...a.toInput(), defaultParcel: null }))).toBe(false);
    expect(a.equals(CategoryTemplate.of({ ...a.toInput(), requiresComposition: false }))).toBe(
      false,
    );
  });
});
