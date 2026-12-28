import { InvalidPromoCodeError } from "./promo-errors.js";

/**
 * **La remise d'un code** (`plan-e4.md`, § 5.6) : en pourcentage entier OU en
 * centimes, jamais les deux. Une valeur, recopiée telle quelle sur
 * l'utilisation d'une sélection.
 */
export type PromoDiscount =
  | { readonly kind: "percent"; readonly percent: number }
  | { readonly kind: "amount"; readonly cents: number };

/** 100 % rendrait le billet gratuit : pour faire moins, on l'offre (§ 3 bis, question 9). */
const MAX_PERCENT = 99;
const MAX_AMOUNT_CENTS = 10_000_000;
const PERCENT_BASE = 100;

/**
 * @throws {InvalidPromoCodeError} aucune remise, les deux, ou hors bornes.
 */
export function promoDiscountOf(
  percentOff: number | null,
  amountOffCents: number | null,
): PromoDiscount {
  if ((percentOff === null) === (amountOffCents === null)) {
    throw new InvalidPromoCodeError(
      "Un code porte une remise, en pourcentage OU en euros : choisissez l'une des deux.",
    );
  }
  if (percentOff !== null) {
    if (!Number.isInteger(percentOff) || percentOff < 1 || percentOff > MAX_PERCENT) {
      throw new InvalidPromoCodeError(
        "Une remise en pourcentage est un nombre entier de 1 à 99 : pour un billet gratuit, offrez-le depuis la liste des inscrits.",
      );
    }
    return { kind: "percent", percent: percentOff };
  }
  const cents = amountOffCents ?? 0;
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > MAX_AMOUNT_CENTS) {
    throw new InvalidPromoCodeError(
      "Une remise en euros est un nombre entier de centimes, d'au moins un centime.",
    );
  }
  return { kind: "amount", cents };
}

/** Les deux colonnes d'une remise, pour l'écrire ou la montrer. */
export function columnsOfDiscount(discount: PromoDiscount): {
  readonly percentOff: number | null;
  readonly amountOffCents: number | null;
} {
  return discount.kind === "percent"
    ? { percentOff: discount.percent, amountOffCents: null }
    : { percentOff: null, amountOffCents: discount.cents };
}

/**
 * **Le prix d'UNE place après la remise** (`plan-e4.md`, § 5.6 et § 3 bis,
 * question 9) : la remise d'un pourcentage s'arrondit au centime INFÉRIEUR
 * (l'acheteur ne gagne jamais un centime d'arrondi sur la société), et le prix
 * ne descend jamais sous le plancher du tarif, ni sous zéro. Un code qui
 * mènerait une place payante à 0 € est refusé à sa déclaration
 * (`assertNeverFree`) et à sa pose sur une sélection.
 */
export function discountedUnitPriceCents(
  unitPriceCents: number,
  floorCents: number | null,
  discount: PromoDiscount,
): number {
  const off =
    discount.kind === "percent"
      ? Math.floor((unitPriceCents * discount.percent) / PERCENT_BASE)
      : discount.cents;
  const floor = Math.min(floorCents ?? 0, unitPriceCents);
  return Math.max(unitPriceCents - off, floor);
}
