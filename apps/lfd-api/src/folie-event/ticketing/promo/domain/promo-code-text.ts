import { InvalidPromoCodeError } from "./promo-errors.js";

/** Lettres, chiffres, tiret et souligné ; de 3 à 32 signes, en commençant par une lettre ou un chiffre. */
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

/**
 * **Les lettres d'un code**, telles qu'elles se rangent : sans espaces autour,
 * en majuscules. « noel25 » et « NOEL25 » sont le même code (`plan-e4.md`,
 * § 5.6) : la saisie est insensible à la casse, la base tient l'unicité sur
 * cette forme.
 *
 * @throws {InvalidPromoCodeError} des signes que l'acheteur ne saurait pas taper.
 */
export function promoCodeText(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (!CODE_PATTERN.test(code)) {
    throw new InvalidPromoCodeError(
      "Un code s'écrit de 3 à 32 lettres sans accent, chiffres, tirets ou soulignés, sans espace.",
    );
  }
  return code;
}

/** La forme rangée, ou `null` : une saisie qui ne peut être aucun code. */
export function promoCodeLookup(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}
