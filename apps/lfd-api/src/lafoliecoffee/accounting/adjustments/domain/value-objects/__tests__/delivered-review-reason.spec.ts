import { DELIVERED_REVIEW_REASON_CODES } from "@lfd/contracts";

import { AdjustmentReasonInvalidError } from "../../errors/adjustment-errors.js";
import { DeliveredReviewReason } from "../delivered-review-reason.js";

describe("DeliveredReviewReason — le motif d'une revue du bon remis", () => {
  it.each([
    "quality_rejected_before_departure",
    "quality_refused_at_delivery",
    "damaged_in_transit",
    "incomplete_batch",
    "preparation_error",
  ])("admet le motif %s, commun comme propre à une ligne", (code) => {
    expect(DeliveredReviewReason.of(code, "").code).toBe(code);
    expect(DeliveredReviewReason.of(code, "", { part: "correction", sku: "CRO" }).code).toBe(code);
  });

  it("chaque motif de la liste se décrit par son libellé", () => {
    for (const code of DELIVERED_REVIEW_REASON_CODES) {
      if (code !== "other") {
        expect(DeliveredReviewReason.of(code, "").describe()).not.toBe("");
      }
    }
    expect(DeliveredReviewReason.of("damaged_in_transit", "caisse tombée").describe()).toBe(
      "Abîmé pendant le transport — caisse tombée",
    );
  });

  it("refuse un motif hors liste en nommant la ligne", () => {
    expect(() =>
      DeliveredReviewReason.of("not_delivered_by_us", "", { part: "extra", sku: "BRI" }),
    ).toThrow(
      new AdjustmentReasonInvalidError(
        "Le motif « not_delivered_by_us » (l'article en plus BRI) n'est pas un motif de revue du bon : choisissez un motif de la liste.",
      ),
    );
  });

  it("« Autre » demande une explication", () => {
    expect(() => DeliveredReviewReason.of("other", " ")).toThrow(AdjustmentReasonInvalidError);
  });
});
