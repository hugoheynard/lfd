import { InvalidCardGroupingError } from "../../errors/invalid-card-grouping.error.js";
import { cardGroupingOf } from "../card-grouping.js";

describe("cardGroupingOf — le réglage de facture carte, relu", () => {
  it("rend les deux valeurs connues", () => {
    expect(cardGroupingOf("per_order")).toBe("per_order");
    expect(cardGroupingOf("per_period")).toBe("per_period");
  });

  it("refuse une valeur inconnue en la citant, au lieu de la prendre pour « par commande »", () => {
    expect(() => cardGroupingOf("monthly")).toThrow(InvalidCardGroupingError);
    expect(() => cardGroupingOf("monthly")).toThrow(/« monthly » inconnu/u);
  });
});
