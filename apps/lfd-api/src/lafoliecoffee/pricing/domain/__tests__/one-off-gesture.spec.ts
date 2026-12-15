import { fromCents, roundToCents } from "@lfd/money";

import { applyOneOffGesture, type OneOffGesture } from "../one-off-gesture.js";
import {
  GestureBelowPriceLimitError,
  GesturePriceAlreadyZeroError,
  GesturePriceNotLowerError,
  InvalidGestureError,
} from "../pricing-errors.js";

/**
 * **Le geste commercial ponctuel** : appliqué en exact au prix qu'a fait la
 * vente, jugé contre sa limite avant l'unique arrondi, refusé plutôt que rogné.
 */

function priced(gesture: OneOffGesture, chain = 100_000, lowest: number | null = null): number {
  return roundToCents(
    applyOneOffGesture(
      gesture,
      fromCents(chain),
      lowest === null ? null : fromCents(lowest),
      chain,
    ),
  );
}

describe("applyOneOffGesture", () => {
  it.each([
    ["un pourcentage", { mode: "percent", value: 3_000 }, 70_000],
    ["offert, sans limite", { mode: "offered" }, 0],
    ["un prix par article", { mode: "unit_price", value: 62_000 }, 62_000],
  ] as const)("%s", (_case, gesture, expected) => {
    expect(priced(gesture)).toBe(expected);
  });

  it("refuse sous la limite et dit le geste maximal, en % et en prix", () => {
    // 0,95 €, limite à 0,6175 € : au plus −35 %.
    const attempt = () => priced({ mode: "percent", value: 5_000 }, 95_000, 61_750);

    expect(attempt).toThrow(GestureBelowPriceLimitError);
    expect(attempt).toThrow("au plus −35 % sur cet article (0,62 € HT l'unité)");
    try {
      attempt();
    } catch (error) {
      expect(error).toMatchObject({ maxDiscountBp: 3_500, minUnitMillicents: 61_750 });
    }
  });

  it("accepte le geste maximal annoncé, au point de base près", () => {
    expect(priced({ mode: "percent", value: 3_500 }, 95_000, 61_750)).toBe(61_750);
  });

  it("refuse « offert » dès qu'une limite borne l'article", () => {
    expect(() => priced({ mode: "offered" }, 100_000, 1)).toThrow(GestureBelowPriceLimitError);
  });

  it("juge la limite en exact, pas sur le prix arrondi", () => {
    // 100 001 à −50 % vaut 50 000,5 : sous une limite de 50 001, même si
    // l'arrondi l'y ramènerait.
    expect(() => priced({ mode: "percent", value: 5_000 }, 100_001, 50_001)).toThrow(
      GestureBelowPriceLimitError,
    );
  });

  it("refuse quand le prix est déjà à zéro", () => {
    expect(() => priced({ mode: "percent", value: 1_000 }, 0)).toThrow(
      GesturePriceAlreadyZeroError,
    );
  });

  it("refuse un prix par article qui n'est pas plus bas", () => {
    expect(() => priced({ mode: "unit_price", value: 100_000 })).toThrow(GesturePriceNotLowerError);
  });

  it.each([0, 10_001, 12.5])("refuse un pourcentage mal formé (%p)", (value) => {
    expect(() => priced({ mode: "percent", value })).toThrow(InvalidGestureError);
  });

  it("refuse un prix par article négatif", () => {
    expect(() => priced({ mode: "unit_price", value: -1 })).toThrow(InvalidGestureError);
  });
});
