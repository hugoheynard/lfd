import { InvalidReferenceError } from "../../errors/detail-errors.js";
import {
  MAKER_NAME_MAX_LENGTH,
  ProductionReference,
  REFERENCE_MAX_LENGTH,
  SupplierReference,
} from "../references.js";

describe("ProductionReference", () => {
  it("rogne la référence et l'atelier", () => {
    expect(ProductionReference.of("  TS-01  ", " Atelier Nord ")).toMatchObject({
      reference: "TS-01",
      workshop: "Atelier Nord",
    });
  });

  it("l'atelier est facultatif : absent ou blanc, il vaut null", () => {
    expect(ProductionReference.of("TS-01", null).workshop).toBeNull();
    expect(ProductionReference.of("TS-01", "   ").workshop).toBeNull();
  });

  it.each(["", "   "])("refuse une référence vide (%p)", (value) => {
    expect(() => ProductionReference.of(value, null)).toThrow(InvalidReferenceError);
    expect(() => ProductionReference.of(value, null)).toThrow(/« référence de modèle » est vide/u);
  });

  it("accepte la longueur limite, refuse un caractère de plus (après rognage)", () => {
    const max = "R".repeat(REFERENCE_MAX_LENGTH);
    expect(ProductionReference.of(` ${max} `, null).reference).toBe(max);
    expect(() => ProductionReference.of(`${max}R`, null)).toThrow(/dépasse 64 caractères/u);
    expect(() => ProductionReference.of("R", "A".repeat(MAKER_NAME_MAX_LENGTH + 1))).toThrow(
      /« atelier » dépasse/u,
    );
  });

  it("deux références égales le sont champ à champ", () => {
    expect(ProductionReference.of("A", null).equals(ProductionReference.of(" A ", ""))).toBe(true);
    expect(ProductionReference.of("A", "X").equals(ProductionReference.of("A", null))).toBe(false);
  });
});

describe("SupplierReference", () => {
  it("exige le fournisseur ET la référence, rognés", () => {
    expect(SupplierReference.of(" Stanley/Stella ", " STTU169 ")).toMatchObject({
      supplier: "Stanley/Stella",
      reference: "STTU169",
    });
    expect(() => SupplierReference.of("", "STTU169")).toThrow(/« fournisseur » est vide/u);
    expect(() => SupplierReference.of("Stanley/Stella", "  ")).toThrow(
      /« référence fournisseur » est vide/u,
    );
  });

  it("refuse un texte trop long", () => {
    expect(() => SupplierReference.of("S".repeat(MAKER_NAME_MAX_LENGTH + 1), "R")).toThrow(
      InvalidReferenceError,
    );
    expect(() => SupplierReference.of("S", "R".repeat(REFERENCE_MAX_LENGTH + 1))).toThrow(
      InvalidReferenceError,
    );
  });
});

describe("références — les bornes, après rognage", () => {
  it("accepte 64 et 120 caractères, refuse 65 et 121, quels que soient les blancs autour", () => {
    const ref = "R".repeat(REFERENCE_MAX_LENGTH);
    const name = "N".repeat(MAKER_NAME_MAX_LENGTH);

    expect(SupplierReference.of(`  ${name}\t`, `\n${ref}  `)).toMatchObject({
      supplier: name,
      reference: ref,
    });
    expect(ProductionReference.of(ref, ` ${name} `).workshop).toBe(name);
    expect(() => SupplierReference.of(`${name}N`, "R")).toThrow(/« fournisseur » dépasse 120/u);
    expect(() => SupplierReference.of("S", `${ref}R`)).toThrow(/dépasse 64/u);
    expect(() => ProductionReference.of("R", `${name}N`)).toThrow(/« atelier » dépasse 120/u);
  });

  it("un atelier de blancs d'espèces variées (tabulation, retour) est absent, pas refusé", () => {
    expect(ProductionReference.of("R", "\t\n ").workshop).toBeNull();
  });

  it("l'atelier vide égale l'atelier absent ; la casse distingue deux références", () => {
    expect(ProductionReference.of("R", "").equals(ProductionReference.of("R", null))).toBe(true);
    expect(SupplierReference.of("S", "abc").equals(SupplierReference.of("S", "ABC"))).toBe(false);
  });
});
