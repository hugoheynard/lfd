/**
 * **Qui demande un prix** — l'étiquette `caller` de la sonde `pricing.resolve`
 * (`documentation/ops/sonde-calcul-des-prix.md`).
 *
 * Obligatoire sur chaque lot : une étiquette par défaut rangerait en silence
 * un appelant neuf sous le nom d'un autre, et la carte mentirait sur qui coûte.
 *
 * - `shelf` : le rayon (vitrine publique et rayon reconnu) ;
 * - `cart` : le panier et son devis ;
 * - `checkout` : la passation — client, boutique ou saisie de l'équipe ;
 * - `estimate` : l'estimation de la saisie de l'équipe, qui compose la
 *   commande sans l'écrire (plan `documentation/commandes/passation/commande-passee-par-l-equipe.md`,
 *   lot P2) — une par changement de la saisie, à ne pas compter en passation ;
 * - `back-office` : les écrans de tarification (projection) ;
 * - `suggestions` : les articles suggérés (habitudes, suggestions du staff,
 *   « souvent pris avec ») — quelques articles du rayon, tarifés seuls
 *   depuis le 2026-11-02 ; avant, ils comptaient sous `shelf`, rayon entier ;
 * - `adjustment` : le complément constaté après coup, tarifé au jour de la
 *   passation de sa commande d'origine (`le-pointage-et-les-rattrapages.md`) — le seul chemin qui écrit avec un prix daté, à ne pas compter en
 *   passation ;
 * - `manual-invoice` : un article du catalogue dans une facture libre ou son
 *   devis (`plan-articles-de-la-facture-libre.md`, § 2.3) — une par changement
 *   de la saisie, à ne pas compter en passation.
 */
export type PricingCaller =
  | "shelf"
  | "cart"
  | "checkout"
  | "estimate"
  | "back-office"
  | "suggestions"
  | "adjustment"
  | "manual-invoice";

/** Le nom de la mesure, lu tel quel par la carte de santé. */
export const PRICING_RESOLVE_TIMING = "pricing.resolve";
