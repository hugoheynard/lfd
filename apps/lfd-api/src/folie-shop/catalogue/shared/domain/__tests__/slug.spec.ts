import { InvalidSlugError } from "../shared-errors.js";
import { Slug, SLUG_MAX_LENGTH } from "../slug.js";

describe("Slug", () => {
  it.each(["t-shirts", "mugs", "a", "t-shirts-enfant-2", "a--b"])("accepte « %s »", (raw) => {
    expect(Slug.of(raw).value).toBe(raw);
  });

  it("rogne les blancs autour", () => {
    expect(Slug.of("  mugs ").value).toBe("mugs");
  });

  it.each(["", "-mugs", "mugs-", "Mugs", "t shirts", "tée", "mugs_x", "mugs/x"])(
    "refuse « %s »",
    (raw) => {
      expect(() => Slug.of(raw)).toThrow(InvalidSlugError);
    },
  );

  // Un nombre seul est une adresse valable (`/2026`) : la forme n'exige pas de lettre.
  it.each(["2026", "0", "a-1-b"])("accepte l'adresse faite de chiffres « %s »", (raw) => {
    expect(Slug.of(raw).value).toBe(raw);
  });

  it.each([
    "mugs-",
    "-",
    "--",
    "mugs\nx",
    "Mugs",
    "MUGS",
    "écharpes",
    "t–shirts",
    "ｍugs",
    "mugs.html",
    "mug s",
  ])(
    "refuse la forme « %s » : tiret final, majuscule, accent, tiret typographique, blanc interne",
    (raw) => {
      expect(() => Slug.of(raw)).toThrow(InvalidSlugError);
    },
  );

  // La borne vaut pour la valeur rognée : les blancs autour ne comptent pas, un
  // tiret en 80e position reste refusé.
  it("mesure la borne de 80 sur l'adresse rognée, et refuse un tiret en dernière position", () => {
    expect(Slug.of(` ${"a".repeat(SLUG_MAX_LENGTH)} `).value).toHaveLength(SLUG_MAX_LENGTH);
    expect(() => Slug.of(`${"a".repeat(SLUG_MAX_LENGTH - 1)}-`)).toThrow(InvalidSlugError);
    expect(() => Slug.of(`${"a".repeat(SLUG_MAX_LENGTH)}a`)).toThrow(InvalidSlugError);
  });

  it("dit l'égalité par la valeur, après rognage", () => {
    expect(Slug.of(" mugs ").equals(Slug.of("mugs"))).toBe(true);
    expect(Slug.of("mugs").equals(Slug.of("mug"))).toBe(false);
  });

  it("refuse une adresse trop longue, et accepte la borne", () => {
    expect(Slug.of("a".repeat(SLUG_MAX_LENGTH)).value).toHaveLength(SLUG_MAX_LENGTH);
    expect(() => Slug.of("a".repeat(SLUG_MAX_LENGTH + 1))).toThrow(/80 caractères au plus/u);
  });
});
