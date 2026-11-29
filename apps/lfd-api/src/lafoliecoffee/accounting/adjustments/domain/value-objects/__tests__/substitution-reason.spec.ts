import { AdjustmentReasonInvalidError } from "../../errors/adjustment-errors.js";
import { SubstitutionReason } from "../substitution-reason.js";

/** Le motif d'un remplacement d'article (`plan-pointage-avant-facture.md`, § 35, partie 7). */
describe("SubstitutionReason", () => {
  it("dit le libellé, puis le texte saisi", () => {
    expect(SubstitutionReason.of("substitution_not_declared", "").describe()).toBe(
      "Article remplacé non saisi",
    );
    expect(
      SubstitutionReason.of("substitution_not_declared", " plus de tradition ").describe(),
    ).toBe("Article remplacé non saisi — plus de tradition");
  });

  it("refuse le motif d'un autre geste, même celui du livré corrigé ou du complément", () => {
    for (const code of ["shortfall_not_declared", "surplus_not_declared", "scan_missed"]) {
      expect(() => SubstitutionReason.of(code, "")).toThrow(AdjustmentReasonInvalidError);
    }
  });

  it("« Autre » demande une explication, et un texte trop long est refusé", () => {
    expect(() => SubstitutionReason.of("other", "  ")).toThrow(AdjustmentReasonInvalidError);
    expect(() => SubstitutionReason.of("other", "x".repeat(401))).toThrow(
      AdjustmentReasonInvalidError,
    );
    expect(SubstitutionReason.of("other", "au téléphone").describe()).toBe("Autre — au téléphone");
  });
});
