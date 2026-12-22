import { cardGroupingAt, type PayerCardGroupingEntry } from "../card-grouping-timeline.js";
import { paris } from "./billing-mode-fixtures.js";

function entry(
  effectiveFrom: Date,
  grouping: PayerCardGroupingEntry["grouping"],
  cancelled = false,
): PayerCardGroupingEntry {
  return {
    id: effectiveFrom.toISOString(),
    effectiveFrom,
    grouping,
    reason: "motif",
    createdAt: paris("2026-09-01"),
    createdByStaffId: "s",
    cancelledAt: cancelled ? paris("2026-09-02") : null,
    cancelledByStaffId: cancelled ? "s" : null,
  };
}

describe("cardGroupingAt — la facture carte d'un payeur à un instant", () => {
  it("sans segment : une facture par commande, jamais changé", () => {
    expect(cardGroupingAt([], paris("2026-10-08"))).toEqual({ grouping: "per_order", since: null });
  });

  it("un changement programmé ne vaut qu'à sa prise d'effet, pas avant", () => {
    const entries = [entry(paris("2026-11-01"), "per_period")];
    expect(cardGroupingAt(entries, paris("2026-10-31", "23:59")).grouping).toBe("per_order");
    expect(cardGroupingAt(entries, paris("2026-11-01"))).toEqual({
      grouping: "per_period",
      since: paris("2026-11-01"),
    });
  });

  it("le dernier segment pris d'effet fait foi ; un annulé ne compte pas", () => {
    const entries = [
      entry(paris("2026-10-01"), "per_period"),
      entry(paris("2026-10-05"), "per_order", true),
    ];
    expect(cardGroupingAt(entries, paris("2026-10-08"))).toEqual({
      grouping: "per_period",
      since: paris("2026-10-01"),
    });
  });

  it("l'ordre de la liste ne compte pas : la prise d'effet la plus récente gagne", () => {
    const entries = [
      entry(paris("2026-10-12"), "per_order"),
      entry(paris("2026-10-01"), "per_period"),
    ];
    expect(cardGroupingAt(entries, paris("2026-10-20")).grouping).toBe("per_order");
  });
});
