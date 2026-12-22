import type { PromotionBuyerKind } from "./promotion-targeting.js";

/**
 * **À quelles promotions a droit une fiche sans compte, saisie au comptoir**
 * (`documentation/promotions/plan-fiche-comptoir-et-promotions.md`, § 1) :
 * celles des particuliers inscrits (le défaut), celles des invités, ou ni
 * l'une ni l'autre — seules « tous les particuliers » et « tout le monde »
 * s'appliquent alors.
 */
export const COUNTER_FICHE_AUDIENCES = ["registered", "guest", "none"] as const;

export type CounterFicheAudience = (typeof COUNTER_FICHE_AUDIENCES)[number];

/** Ce qui se passait avant le réglage : la fiche compte comme une inscrite. */
export const DEFAULT_COUNTER_FICHE_AUDIENCE: CounterFicheAudience = "registered";

/** La valeur dans le vocabulaire du domaine, ou `null` si elle n'en est pas une. */
export function asCounterFicheAudience(value: string): CounterFicheAudience | null {
  return COUNTER_FICHE_AUDIENCES.find((audience) => audience === value) ?? null;
}

/**
 * Le public des promotions qu'une fiche SANS compte reçoit sous ce réglage.
 * « Ni l'un ni l'autre » est `unknown`, la valeur qui n'admet ni les invités
 * ni les inscrits (`promotion-targeting.ts`) : elle n'invente rien.
 */
export function promotionBuyerKindOfCounterFiche(
  audience: CounterFicheAudience,
): PromotionBuyerKind {
  return audience === "none" ? "unknown" : audience;
}
