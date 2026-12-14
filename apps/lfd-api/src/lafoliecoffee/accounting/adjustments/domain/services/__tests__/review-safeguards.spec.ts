import { ReviewSafeguardsBothOffError } from "../../errors/review-safeguard-errors.js";
import { ensureSomeReview, fourEyesIsOn } from "../review-safeguards.js";

/** Les deux réglages qui font relire une correction avant la facture. */
describe("fourEyesIsOn", () => {
  it("ligne absente : allumée, l'état d'avant le réglage", () => {
    expect(fourEyesIsOn(null)).toBe(true);
  });

  it("lit la ligne quand elle existe", () => {
    expect(fourEyesIsOn({ enabled: true })).toBe(true);
    expect(fourEyesIsOn({ enabled: false })).toBe(false);
  });
});

describe("ensureSomeReview — les deux ne s'éteignent jamais ensemble", () => {
  it.each([
    [true, true],
    [true, false],
    [false, true],
  ])("validation à deux %s, pointage %s : admis", (fourEyes, pointageHolds) => {
    expect(() => ensureSomeReview({ fourEyes, pointageHolds }, "four_eyes")).not.toThrow();
  });

  it("les deux éteints : refusé, avec le geste de sortie du réglage qu'on éteignait", () => {
    const both = { fourEyes: false, pointageHolds: false };

    expect(() => ensureSomeReview(both, "four_eyes")).toThrow(/Allumez d'abord le pointage\./u);
    expect(() => ensureSomeReview(both, "pointage_hold")).toThrow(
      /Allumez d'abord la validation à quatre yeux\./u,
    );
    expect(() => ensureSomeReview(both, "four_eyes")).toThrow(ReviewSafeguardsBothOffError);
  });
});
