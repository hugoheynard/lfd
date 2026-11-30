import { ADJUSTMENT_REASON_TEXT_MAX } from "@lfd/contracts";

import { AdjustmentReasonInvalidError } from "../../errors/adjustment-errors.js";
import { ObservedCancellationReason } from "../observed-cancellation-reason.js";

describe("ObservedCancellationReason — la cause et sa précision", () => {
  it("une cause qui se dit d'elle-même se passe de précision", () => {
    expect(ObservedCancellationReason.of("customer_absent", " ").describe()).toBe("Client absent");
  });

  it("la précision suit la cause", () => {
    expect(ObservedCancellationReason.of("duplicate", "passée deux fois").describe()).toBe(
      "Doublon d'une autre commande — passée deux fois",
    );
  });

  it("« Autre » sans précision est refusée, en disant quoi compléter", () => {
    const refusal = () => ObservedCancellationReason.of("other", "  ");

    expect(refusal).toThrow(AdjustmentReasonInvalidError);
    expect(refusal).toThrow(/« Autre » demande une précision/u);
  });

  it("« Autre » avec sa précision passe", () => {
    expect(ObservedCancellationReason.of("other", "chantier fermé").describe()).toBe(
      "Autre — chantier fermé",
    );
  });

  it("une précision trop longue est refusée", () => {
    expect(() =>
      ObservedCancellationReason.of("other", "a".repeat(ADJUSTMENT_REASON_TEXT_MAX + 1)),
    ).toThrow(AdjustmentReasonInvalidError);
  });
});
