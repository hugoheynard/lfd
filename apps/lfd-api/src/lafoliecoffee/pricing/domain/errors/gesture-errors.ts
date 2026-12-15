/**
 * **Les refus d'un GESTE COMMERCIAL ponctuel** sur une ligne remise.
 *
 * Un geste ne se rogne jamais en silence : s'il ne peut pas agir tel quel, il
 * est refusé, et le refus dit ce qui était possible.
 */

import { centsFromMillicents } from "@lfd/money";

import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

const BASIS_POINTS_PER_PERCENT = 100;
const CENTS_PER_EURO = 100;

/**
 * Le geste ferait passer le prix sous la limite de prix de l'article.
 *
 * Il n'est pas amputé jusqu'à la limite : un « offert » qui ne l'est pas
 * serait un mensonge sur la facture. Le refus porte le geste maximal, en
 * pourcentage (points de base, arrondi vers le bas) et en prix unitaire
 * (millicentimes, la limite arrondie comme tout prix).
 */
export class GestureBelowPriceLimitError extends BusinessError {
  constructor(
    readonly maxDiscountBp: number,
    readonly minUnitMillicents: number,
  ) {
    super(
      "pricing.gesture.below_price_limit",
      `La limite de prix permet au plus −${percentLabel(maxDiscountBp)} % sur cet article ` +
        `(${euroLabel(minUnitMillicents)} € HT l'unité) : réduisez le geste.`,
    );
  }
}

/** Le prix demandé n'est pas plus bas que le prix de la chaîne : ce n'est pas un geste. */
export class GesturePriceNotLowerError extends BusinessError {
  constructor(readonly chainUnitMillicents: number) {
    super(
      "pricing.gesture.price_not_lower",
      `Le prix demandé n'est pas plus bas que le prix de la commande ` +
        `(${euroLabel(chainUnitMillicents)} € HT l'unité) : il n'y a pas de geste à faire.`,
    );
  }
}

/** La chaîne a déjà ramené le prix à zéro : il n'y a rien à offrir. */
export class GesturePriceAlreadyZeroError extends BusinessError {
  constructor() {
    super(
      "pricing.gesture.price_already_zero",
      "Cet article est déjà à 0 € sur la commande : il n'y a rien à offrir ni à réduire.",
    );
  }
}

/** Un geste mal formé : pourcentage hors de ]0 ; 100 %], prix négatif ou non entier. */
export class InvalidGestureError extends DomainError {
  constructor(readonly reason: string) {
    super("pricing.gesture.invalid", `Geste commercial invalide : ${reason}.`);
  }
}

/** « 40 » ou « 12,50 » : des points de base, en pourcentage. */
export function percentLabel(bp: number): string {
  const whole = Math.floor(bp / BASIS_POINTS_PER_PERCENT);
  const rest = bp % BASIS_POINTS_PER_PERCENT;
  return rest === 0 ? `${whole}` : `${whole},${String(rest).padStart(2, "0")}`;
}

/** « 0,95 » : des millicentimes, au centime. */
export function euroLabel(millicents: number): string {
  const cents = centsFromMillicents(millicents);
  const rest = cents % CENTS_PER_EURO;
  return `${Math.floor(cents / CENTS_PER_EURO)},${String(rest).padStart(2, "0")}`;
}
