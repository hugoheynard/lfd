import { PromoCodeMakesFreeError } from "../promo-errors.js";
import { assertNeverFree } from "../promo-targets.js";

const plein = { id: "t1", name: "Plein", lowestPriceCents: 1500, floorCents: null };

describe("assertNeverFree — pour faire moins, on offre le billet (q9)", () => {
  it("laisse passer une remise qui laisse au moins un centime", () => {
    expect(() => assertNeverFree({ kind: "amount", cents: 1499 }, [plein])).not.toThrow();
    expect(() => assertNeverFree({ kind: "percent", percent: 99 }, [plein])).not.toThrow();
  });

  it("refuse une remise qui atteint ou dépasse le prix, en nommant le tarif", () => {
    expect(() => assertNeverFree({ kind: "amount", cents: 1500 }, [plein])).toThrow(
      PromoCodeMakesFreeError,
    );
    expect(() => assertNeverFree({ kind: "amount", cents: 9000 }, [plein])).toThrow(/« Plein »/);
  });

  it("un plancher nul ne protège pas : le tarif tomberait quand même à 0 €", () => {
    expect(() =>
      assertNeverFree({ kind: "amount", cents: 1500 }, [{ ...plein, floorCents: 0 }]),
    ).toThrow(PromoCodeMakesFreeError);
  });

  it("un plancher positif ou un tarif gratuit ne sont pas concernés", () => {
    expect(() =>
      assertNeverFree({ kind: "amount", cents: 9000 }, [
        { ...plein, floorCents: 100 },
        { ...plein, id: "t2", lowestPriceCents: 0 },
      ]),
    ).not.toThrow();
  });
});
