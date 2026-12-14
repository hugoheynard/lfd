import {
  DELIVERED_REVIEW_REASON_CODES,
  DELIVERED_REVIEW_REASON_GROUP_OF,
  DELIVERED_REVIEW_REASON_GROUPS,
} from "../accounting-delivered-review.js";

describe("les motifs de « Revoir le bon remis », groupés", () => {
  it("la liste des motifs suit l'ordre des groupes : une liste groupée se lit d'un trait", () => {
    const groups = DELIVERED_REVIEW_REASON_CODES.map(
      (code) => DELIVERED_REVIEW_REASON_GROUP_OF[code],
    );
    const order = groups.map((group) => DELIVERED_REVIEW_REASON_GROUPS.indexOf(group));

    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(new Set(groups)).toEqual(new Set(DELIVERED_REVIEW_REASON_GROUPS));
  });

  it("range les motifs de qualité ensemble, à part de ceux de la saisie", () => {
    expect(DELIVERED_REVIEW_REASON_GROUP_OF).toMatchObject({
      quality_rejected_before_departure: "quality",
      quality_refused_at_delivery: "quality",
      damaged_in_transit: "quality",
      incomplete_batch: "production",
      preparation_error: "preparation",
      substitution_not_declared: "entry",
    });
  });
});
