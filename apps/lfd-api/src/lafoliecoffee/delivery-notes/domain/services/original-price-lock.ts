import type { SubstitutionReadPricing } from "@lfd/contracts";

import { OriginalPriceLockedError } from "../errors/delivered-review-errors.js";

/**
 * Les prix d'un remplacement qui posent une remise de plafond, calculée sur
 * la base du bon d'origine : au prix d'origine, et le plafond TTC des
 * propositions d'avant le choix du prix (`legacy_ceiling`).
 */
const LOCKING_PRICINGS: ReadonlySet<SubstitutionReadPricing> = new Set<SubstitutionReadPricing>([
  "as_ordered",
  "legacy_ceiling",
]);

/**
 * **Le verrou du prix d'origine** (`plan-revoir-le-bon-remis.md`, § 2.7) — une
 * seule règle, lue par chaque geste qui change la base du bon remis : le
 * livré corrigé, le remplacement d'un article, et la revue du bon quand elle
 * corrige ou remplace.
 *
 * Un remplacement appliqué « au prix d'origine » — ou plafonné par une
 * proposition d'avant le choix du prix — a écrit un complément dont la remise
 * est calculée sur la base du bon d'origine. Rejouer depuis
 * l'origine demanderait de défaire ce complément, ce que rien ne fait ; une
 * correction ultérieure redécouperait les remises du bon sans que celle du
 * complément suive. La base est donc figée. Un remplacement « au prix du
 * remplaçant » ne pose pas de cible : il ne verrouille rien.
 *
 * `pricings` : le prix de chaque remplacement appliqué sur ce bon (`null`
 * pour un complément qui n'en est pas un).
 *
 * @throws {OriginalPriceLockedError}
 */
export function ensureBaseUnlocked(pricings: readonly (SubstitutionReadPricing | null)[]): void {
  if (pricings.some((pricing) => pricing !== null && LOCKING_PRICINGS.has(pricing))) {
    throw new OriginalPriceLockedError();
  }
}
