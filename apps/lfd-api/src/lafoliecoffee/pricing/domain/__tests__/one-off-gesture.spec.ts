import type { PriceAlteration, PriceFloor, PriceRule, PricingContext } from "../price-rule.js";
import type { PriceInputs } from "../resolve-price.js";
import {
  GestureBelowPriceLimitError,
  GesturePriceAlreadyZeroError,
  GesturePriceNotLowerError,
  InvalidGestureError,
} from "../pricing-errors.js";
import { resolvePrice } from "../resolve-price.js";

/**
 * **Le geste commercial ponctuel** (`plan-geste-commercial.md`, § 2.1–2.2) :
 * appliqué en exact après les quatre étages, jugé contre la limite avant
 * l'unique arrondi, refusé plutôt que rogné.
 */

// Instants sans sens calendaire : seul leur ordre compte, aucun n'est comparé à l'horloge.
const OPENED = new Date(0);
const AT = new Date(86_400_000);

const CONTEXT: PricingContext = {
  at: AT,
  quantity: 1,
  variantSku: "CRO-001-U",
  productSku: "CRO-001",
  categoryPath: ["fam-vien"],
  saleUnit: "piece",
  companyId: "cmp_dupont",
  pricingCompanyId: "cmp_dupont",
  segmentId: null,
  cumulativeQuantity: null,
};

const NO_INPUTS: PriceInputs = { rules: [], ladders: [], mercuriale: null, promotions: [] };

function decrease(id: string, stage: PriceRule["stage"], bp: number): PriceRule {
  return rule(id, stage, { direction: "decrease", mode: "percent", bp });
}

function minus(id: string, millicents: number): PriceRule {
  return rule(id, "promotion", { direction: "decrease", mode: "amount", millicents });
}

function rule(id: string, stage: PriceRule["stage"], alteration: PriceAlteration): PriceRule {
  return {
    id,
    stage,
    scope: { type: "global", id: null },
    audience: { type: "all", id: null },
    minQuantity: null,
    validFrom: OPENED,
    validTo: null,
    suspendedFrom: null,
    label: id,
    stacksOverMercuriale: false,
    nature: "alter",
    alteration,
  };
}

const HALF_FLOOR: PriceFloor = { mode: "percent", bp: 5_000 };

describe("resolvePrice — geste ponctuel", () => {
  it("sans geste, rend exactement le résultat de la chaîne, sans champ de geste", () => {
    const withNull = resolvePrice(100_000, NO_INPUTS, CONTEXT, HALF_FLOOR, null);
    const omitted = resolvePrice(100_000, NO_INPUTS, CONTEXT, HALF_FLOOR);

    expect(withNull).toEqual(omitted);
    expect("gesture" in omitted).toBe(false);
  });

  it("applique un pourcentage et expose le prix de la chaîne avant lui", () => {
    const result = resolvePrice(100_000, NO_INPUTS, CONTEXT, null, {
      mode: "percent",
      value: 3_000,
    });

    expect(result.finalMillicents).toBe(70_000);
    expect(result.gesture).toEqual({ mode: "percent", value: 3_000, chainUnitMillicents: 100_000 });
  });

  it("offre sans limite : zéro", () => {
    const result = resolvePrice(100_000, NO_INPUTS, CONTEXT, null, { mode: "offered" });

    expect(result.finalMillicents).toBe(0);
    expect(result.clampedToZero).toBe(false);
  });

  it("pose un prix par article", () => {
    const result = resolvePrice(100_000, NO_INPUTS, CONTEXT, null, {
      mode: "unit_price",
      value: 62_000,
    });

    expect(result.finalMillicents).toBe(62_000);
  });

  it("refuse sous la limite et dit le geste maximal, en % et en prix", () => {
    // Chaîne à 0,95 € (−5 %), limite à 0,6175 € : au plus −35 %.
    const inputs = { ...NO_INPUTS, rules: [decrease("promo", "promotion", 500)] };
    const floor: PriceFloor = { mode: "amount", millicents: 61_750 };

    const attempt = (): unknown =>
      resolvePrice(100_000, inputs, CONTEXT, floor, { mode: "percent", value: 5_000 });

    expect(attempt).toThrow(GestureBelowPriceLimitError);
    expect(attempt).toThrow("au plus −35 % sur cet article (0,62 € HT l'unité)");
    try {
      attempt();
    } catch (error) {
      expect(error).toMatchObject({ maxDiscountBp: 3_500, minUnitMillicents: 61_750 });
    }
  });

  it("accepte le geste maximal annoncé, au point de base près", () => {
    const inputs = { ...NO_INPUTS, rules: [decrease("promo", "promotion", 500)] };
    const floor: PriceFloor = { mode: "amount", millicents: 61_750 };

    const result = resolvePrice(100_000, inputs, CONTEXT, floor, { mode: "percent", value: 3_500 });

    expect(result.finalMillicents).toBe(61_750);
  });

  it("refuse « offert » dès qu'une limite borne l'article", () => {
    expect(() =>
      resolvePrice(100_000, NO_INPUTS, CONTEXT, HALF_FLOOR, { mode: "offered" }),
    ).toThrow(GestureBelowPriceLimitError);
  });

  it("juge la limite en exact, pas sur le prix arrondi", () => {
    // Limite à 33,33 % de 100 001 : 33 330,33… millicentimes, que l'arrondi
    // ramènerait à 33 330. Un prix posé à 33 330 est SOUS la limite exacte.
    const third: PriceFloor = { mode: "percent", bp: 3_333 };
    const canonical = 100_001;

    expect(() =>
      resolvePrice(canonical, NO_INPUTS, CONTEXT, third, { mode: "unit_price", value: 33_330 }),
    ).toThrow(GestureBelowPriceLimitError);
  });

  it("se cumule avec une règle `geste` du tarif, la règle d'abord", () => {
    const inputs = { ...NO_INPUTS, rules: [decrease("geste-client", "geste", 1_000)] };

    const result = resolvePrice(100_000, inputs, CONTEXT, null, { mode: "percent", value: 5_000 });

    expect(result.steps.map((step) => step.stage)).toEqual(["geste"]);
    expect(result.gesture?.chainUnitMillicents).toBe(90_000);
    expect(result.finalMillicents).toBe(45_000);
  });

  it("n'arrondit qu'une fois, après la chaîne et le geste", () => {
    // 100 005 × 0,9 = 90 004,5 puis × 0,9 = 81 004,05 → 81 004. Arrondir après
    // la promotion aurait rendu 90 005, puis 81 004,5 → 81 005.
    const inputs = { ...NO_INPUTS, rules: [decrease("promo", "promotion", 1_000)] };

    const result = resolvePrice(100_005, inputs, CONTEXT, null, { mode: "percent", value: 1_000 });

    expect(result.finalMillicents).toBe(81_004);
  });

  it("refuse quand la chaîne a déjà ramené le prix à zéro", () => {
    const inputs = { ...NO_INPUTS, rules: [minus("moins-5", 500_000)] };

    expect(() =>
      resolvePrice(200_000, inputs, CONTEXT, null, { mode: "percent", value: 1_000 }),
    ).toThrow(GesturePriceAlreadyZeroError);
  });

  it("refuse un prix par article qui n'est pas plus bas", () => {
    expect(() =>
      resolvePrice(100_000, NO_INPUTS, CONTEXT, null, { mode: "unit_price", value: 100_000 }),
    ).toThrow(GesturePriceNotLowerError);
  });

  it.each([0, 10_001, 12.5])("refuse un pourcentage mal formé (%p)", (value) => {
    expect(() =>
      resolvePrice(100_000, NO_INPUTS, CONTEXT, null, { mode: "percent", value }),
    ).toThrow(InvalidGestureError);
  });

  it("refuse un prix par article négatif", () => {
    expect(() =>
      resolvePrice(100_000, NO_INPUTS, CONTEXT, null, { mode: "unit_price", value: -1 }),
    ).toThrow(InvalidGestureError);
  });
});
