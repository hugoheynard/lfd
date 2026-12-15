import { compareExact, fromCents, roundToCents, scaleByBasisPoints, type Exact } from "@lfd/money";

import {
  GestureBelowPriceLimitError,
  GesturePriceAlreadyZeroError,
  GesturePriceNotLowerError,
  InvalidGestureError,
} from "./errors/gesture-errors.js";

const FULL_BP = 10_000;

/**
 * **Un geste commercial ponctuel**, posé à la revue d'une ligne remise.
 *
 * `percent` porte des points de base de baisse, `unit_price` un prix unitaire
 * en millicentimes ; `offered` ne porte rien — c'est zéro.
 */
export type OneOffGesture =
  | { readonly mode: "offered" }
  | { readonly mode: "percent"; readonly value: number }
  | { readonly mode: "unit_price"; readonly value: number };

/**
 * Le geste tel qu'il a agi : la forme demandée, plus le prix de la chaîne
 * AVANT lui — celui que la facture compare à la promotion.
 */
export type AppliedGesture = OneOffGesture & { readonly chainUnitMillicents: number };

/**
 * Applique le geste **en exact**, après les quatre étages, et juge le plancher.
 *
 * Il vient après la règle `geste` du tarif du client — les deux se cumulent
 * (décidé par Hugo le 2026-12-15, Q1) — et avant l'unique arrondi. Le refus se
 * juge en exact contre la même valeur qui relève le prix sans geste ; il n'y a
 * pas de dérogation au-delà de la limite (Q3).
 *
 * @param chain le prix exact sortant de la chaîne, avant plancher.
 * @param lowest la limite exacte en vigueur, ou `null`.
 * @param chainUnitMillicents le prix de la chaîne une fois arrondi, plancher compris.
 * @throws {InvalidGestureError} pourcentage hors bornes, prix négatif ou non entier.
 * @throws {GesturePriceAlreadyZeroError} la chaîne rend déjà zéro.
 * @throws {GesturePriceNotLowerError} le geste ne baisse pas le prix.
 * @throws {GestureBelowPriceLimitError} le geste passerait sous la limite.
 */
export function applyOneOffGesture(
  gesture: OneOffGesture,
  chain: Exact,
  lowest: Exact | null,
  chainUnitMillicents: number,
): Exact {
  assertWellFormed(gesture);
  if (chainUnitMillicents <= 0) {
    throw new GesturePriceAlreadyZeroError();
  }
  const gestured = gesturedPrice(gesture, chain);
  if (compareExact(gestured, chain) >= 0) {
    throw new GesturePriceNotLowerError(chainUnitMillicents);
  }
  if (lowest !== null && compareExact(gestured, lowest) < 0) {
    throw new GestureBelowPriceLimitError(maxDiscountBp(chain, lowest), roundToCents(lowest));
  }
  return gestured;
}

function gesturedPrice(gesture: OneOffGesture, chain: Exact): Exact {
  switch (gesture.mode) {
    case "offered":
      return fromCents(0);
    case "percent":
      return scaleByBasisPoints(chain, gesture.value, -1);
    case "unit_price":
      return fromCents(gesture.value);
  }
}

function assertWellFormed(gesture: OneOffGesture): void {
  if (gesture.mode === "percent") {
    if (!Number.isInteger(gesture.value) || gesture.value <= 0 || gesture.value > FULL_BP) {
      throw new InvalidGestureError("le pourcentage doit être compris entre 0,01 % et 100 %");
    }
  }
  if (gesture.mode === "unit_price") {
    if (!Number.isInteger(gesture.value) || gesture.value < 0) {
      throw new InvalidGestureError("le prix par article doit être un montant positif ou nul");
    }
  }
}

/**
 * La plus forte baisse, en points de base **arrondis vers le bas**, qui reste
 * au-dessus de la limite. Zéro si la chaîne est déjà à la limite ou dessous.
 */
function maxDiscountBp(chain: Exact, lowest: Exact): number {
  const headroom = chain.num * lowest.den - lowest.num * chain.den;
  if (headroom <= 0n) {
    return 0;
  }
  return Number((headroom * BigInt(FULL_BP)) / (chain.num * lowest.den));
}
