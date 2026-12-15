import {
  gestureMention,
  gesturePhrase,
  promotionBeforeGestureMention,
} from "../gesture-wording.js";

/** Les mots du geste commercial sur le papier (`plan-geste-commercial.md`, § 5). */

const CHAIN = 93_000;

describe("gestureMention", () => {
  it("dit « offert »", () => {
    expect(
      gestureMention({ mode: "offered", chainUnitMillicents: CHAIN, reasonCode: "goodwill" }),
    ).toBe("Geste commercial offert");
  });

  it("dit le pourcentage, deux décimales au plus", () => {
    const percent = (value: number) =>
      gestureMention({ mode: "percent", value, chainUnitMillicents: CHAIN, reasonCode: "other" });
    expect(percent(5_000)).toBe("Geste commercial -50 %");
    expect(percent(1_250)).toBe("Geste commercial -12,5 %");
    expect(percent(1_075)).toBe("Geste commercial -10,75 %");
  });

  it("dit le prix consenti, HT", () => {
    expect(
      gestureMention({
        mode: "unit_price",
        value: 62_000,
        chainUnitMillicents: CHAIN,
        reasonCode: "quality_issue",
      }),
    ).toBe("Geste commercial, prix consenti 0,62 € HT");
  });

  it("ne dit jamais le motif interne", () => {
    expect(
      gestureMention({ mode: "offered", chainUnitMillicents: CHAIN, reasonCode: "damaged_goods" }),
    ).not.toContain("damaged");
  });
});

describe("promotionBeforeGestureMention", () => {
  it("chiffre la part de la promotion contre le prix d'avant le geste, pas contre le net", () => {
    expect(promotionBeforeGestureMention(["Printemps"], 93_000, 81_840)).toBe("Printemps -12 %");
  });

  it("nomme plusieurs promotions de l'étage à la suite", () => {
    expect(promotionBeforeGestureMention(["A", "B"], 100_000, 80_000)).toBe("A, B -20 %");
  });
});

describe("gesturePhrase", () => {
  it("nomme la commande d'origine", () => {
    expect(gesturePhrase("ORD-48")).toBe("Geste commercial sur ORD-48");
  });
});
