import { AdjustmentReasonInvalidError } from "../../errors/adjustment-errors.js";
import { DeliveredCorrectionReason } from "../delivered-correction-reason.js";

/** Le motif d'un livré corrigé (`plan-pointage-avant-facture.md`, § 33) : sa liste, et « Autre » avec un texte. */
describe("DeliveredCorrectionReason", () => {
  it("dit le libellé, puis le texte saisi", () => {
    expect(DeliveredCorrectionReason.of("shortfall_not_declared", "").describe()).toBe(
      "Manque non déclaré au départ",
    );
    expect(
      DeliveredCorrectionReason.of("shortfall_not_declared", "  deux écrasés ").describe(),
    ).toBe("Manque non déclaré au départ — deux écrasés");
  });

  it("refuse un motif hors de la liste du geste, même celui d'un autre geste", () => {
    expect(() => DeliveredCorrectionReason.of("scan_missed", "")).toThrow(
      AdjustmentReasonInvalidError,
    );
    expect(() => DeliveredCorrectionReason.of("customer_absent", "")).toThrow(
      AdjustmentReasonInvalidError,
    );
  });

  it("« Autre » demande une explication", () => {
    expect(() => DeliveredCorrectionReason.of("other", "   ")).toThrow(
      AdjustmentReasonInvalidError,
    );
    expect(DeliveredCorrectionReason.of("other", "client au téléphone").describe()).toBe(
      "Autre — client au téléphone",
    );
  });

  it("refuse un texte au-delà de 400 caractères", () => {
    expect(() => DeliveredCorrectionReason.of("other", "x".repeat(401))).toThrow(
      AdjustmentReasonInvalidError,
    );
  });
});
