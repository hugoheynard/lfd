import { ADJUSTMENT_REASON_TEXT_MAX, HANDOVER_ADJUSTMENT_REASON_CODES } from "@lfd/contracts";

import { AFTER_THE_FACT_REASON_MAX } from "../../../../../../handover/channels/commerce/index.js";
import { AdjustmentReasonInvalidError } from "../../errors/adjustment-errors.js";
import { AdjustmentReason } from "../adjustment-reason.js";

/** Le motif d'un rattrapage : un code fermé, et un texte obligatoire pour « Autre ». */
describe("AdjustmentReason", () => {
  it("un code sans texte se dit par son libellé seul", () => {
    const reason = AdjustmentReason.of("scan_missed", "  ");

    expect(reason.code).toBe("scan_missed");
    expect(reason.text).toBe("");
    expect(reason.describe()).toBe("Scan raté");
  });

  it("un code avec texte se dit « libellé — texte », sans les espaces de bord", () => {
    expect(AdjustmentReason.of("driver_offline", "  zone blanche  ").describe()).toBe(
      "Livreur sans réseau — zone blanche",
    );
  });

  it("« Autre » sans texte est refusé, en disant quoi compléter", () => {
    const refusal = () => AdjustmentReason.of("other", " ");

    expect(refusal).toThrow(AdjustmentReasonInvalidError);
    expect(refusal).toThrow(/« Autre » demande une explication/u);
  });

  it("« Geste non réalisé sur l'application staff » se suffit, sans précision", () => {
    expect(AdjustmentReason.of("not_recorded_in_staff_app", "").describe()).toBe(
      "Geste non réalisé sur l'application staff",
    );
  });

  it("« Autre » avec texte passe", () => {
    expect(AdjustmentReason.of("other", "client pressé").describe()).toBe("Autre — client pressé");
  });

  it("borne le texte, et le motif composé tient dans la longueur que le retrait admet", () => {
    const longest = "a".repeat(ADJUSTMENT_REASON_TEXT_MAX);
    expect(() => AdjustmentReason.of("other", `${longest}a`)).toThrow(/dépasse/u);
    for (const code of HANDOVER_ADJUSTMENT_REASON_CODES) {
      expect(AdjustmentReason.of(code, longest).describe().length).toBeLessThanOrEqual(
        AFTER_THE_FACT_REASON_MAX,
      );
    }
  });
});
