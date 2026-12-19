import { InvalidPaymentSettingsError } from "../errors/pricing-errors.js";
import { sameVatRate, VatRate } from "../value-objects/vat-rate.js";

/** Les moyens qu'un événement peut accepter. Des valeurs écrites : elles gardent leur nom. */
export const PAYMENT_METHODS = ["card", "transfer"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 * Ce que fait un paiement arrivé après l'échéance de la sélection quand il n'y a
 * plus de place : le rembourser, ou dépasser la jauge.
 */
export const LATE_PAYMENT_POLICIES = ["refund", "overbook"] as const;
export type LatePaymentPolicy = (typeof LATE_PAYMENT_POLICIES)[number];

export const MIN_HOLD_MINUTES = 5;
export const MAX_HOLD_MINUTES = 30;
const DEFAULT_HOLD_MINUTES = 10;
const ACCOUNT_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/u;

/** Ce que l'équipe saisit. */
export interface PaymentSettingsInput {
  /** En pourcentage, `5.5` ; `null` : chaque tarif payant porte le sien. */
  readonly vatRatePercent: number | null;
  readonly holdMinutes: number;
  readonly latePaymentPolicy: LatePaymentPolicy;
  readonly paymentMethods: readonly PaymentMethod[];
  /** Le compte qui encaisse par carte, par son nom au registre ; `null` : pas encore choisi. */
  readonly cardAccount: string | null;
}

/**
 * **Comment l'événement se paie** (`plan-e4.md`, § 5.1) : le taux de TVA de
 * ses tarifs, la durée d'une sélection, le sort d'un paiement tardif, les
 * moyens cochés et le compte qui encaisse. Une date de rendez-vous les recopie
 * comme le reste.
 */
export interface PaymentSettings {
  readonly vatRate: VatRate | null;
  readonly holdMinutes: number;
  readonly latePaymentPolicy: LatePaymentPolicy;
  /** Rangés dans l'ordre de `PAYMENT_METHODS`, sans doublon. */
  readonly paymentMethods: readonly PaymentMethod[];
  readonly cardAccount: string | null;
}

/** Ce qu'un événement neuf porte : dix minutes, on rembourse, rien de coché. */
export const DEFAULT_PAYMENT: PaymentSettings = {
  vatRate: null,
  holdMinutes: DEFAULT_HOLD_MINUTES,
  latePaymentPolicy: "refund",
  paymentMethods: [],
  cardAccount: null,
};

/** @throws {InvalidPaymentSettingsError} un réglage impossible, nommé. */
export function checkedPayment(input: PaymentSettingsInput): PaymentSettings {
  const { holdMinutes, latePaymentPolicy, cardAccount } = input;
  if (
    !Number.isInteger(holdMinutes) ||
    holdMinutes < MIN_HOLD_MINUTES ||
    holdMinutes > MAX_HOLD_MINUTES
  ) {
    throw new InvalidPaymentSettingsError(
      `Une sélection est gardée de ${String(MIN_HOLD_MINUTES)} à ${String(MAX_HOLD_MINUTES)} minutes, en minutes entières.`,
    );
  }
  if (!LATE_PAYMENT_POLICIES.includes(latePaymentPolicy)) {
    throw new InvalidPaymentSettingsError(
      "Un paiement tardif se rembourse (refund) ou dépasse la jauge (overbook).",
    );
  }
  if (input.paymentMethods.some((method) => !PAYMENT_METHODS.includes(method))) {
    throw new InvalidPaymentSettingsError("Les moyens de paiement sont la carte et le virement.");
  }
  if (cardAccount !== null && !ACCOUNT_NAME.test(cardAccount)) {
    throw new InvalidPaymentSettingsError(
      "Le compte qui encaisse se nomme comme au registre : minuscules, chiffres et tirets.",
    );
  }
  return {
    vatRate: VatRate.optional(input.vatRatePercent, "Événement"),
    holdMinutes,
    latePaymentPolicy,
    paymentMethods: PAYMENT_METHODS.filter((method) => input.paymentMethods.includes(method)),
    cardAccount,
  };
}

/** « TVA 5,5 %, garde 10 min, rembourser, carte (lfc-stripe) ». */
export function sayPayment(payment: PaymentSettings): string {
  const methods = payment.paymentMethods.length === 0 ? "aucun moyen" : payment.paymentMethods;
  return [
    payment.vatRate === null ? "sans TVA d'événement" : `TVA ${payment.vatRate.toString()}`,
    `garde ${String(payment.holdMinutes)} min`,
    payment.latePaymentPolicy === "refund" ? "paiement tardif remboursé" : "jauge dépassable",
    typeof methods === "string" ? methods : methods.join(" + "),
    `compte ${payment.cardAccount ?? "non choisi"}`,
  ].join(", ");
}

export function samePayment(a: PaymentSettings, b: PaymentSettings): boolean {
  return (
    sameVatRate(a.vatRate, b.vatRate) &&
    a.holdMinutes === b.holdMinutes &&
    a.latePaymentPolicy === b.latePaymentPolicy &&
    a.cardAccount === b.cardAccount &&
    a.paymentMethods.join() === b.paymentMethods.join()
  );
}
