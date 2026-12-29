import { BackorderBilledOutsideError } from "../../errors/backorder-errors.js";
import { backorderCollectsAtTill, ensureBackorderVenue } from "../backorder-settlement.js";

describe("le règlement d'un reliquat, selon son origine", () => {
  it("🔴 facturée hors de l'application : jamais à la caisse, seulement offert", () => {
    expect(() => ensureBackorderVenue("billed_outside", "shop_till")).toThrow(
      BackorderBilledOutsideError,
    );
    expect(() => ensureBackorderVenue("billed_outside", "offered")).not.toThrow();
  });

  it.each(["shop_till", "shop_till_prepaid", "third_party_app", null] as const)(
    "origine %s : la caisse et l'offre restent ouvertes",
    (origin) => {
      expect(backorderCollectsAtTill(origin)).toBe(true);
      expect(() => ensureBackorderVenue(origin, "shop_till")).not.toThrow();
      expect(() => ensureBackorderVenue(origin, "offered")).not.toThrow();
    },
  );
});
