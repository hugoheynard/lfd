import type { ThirdPartySettlement } from "./third-party-settlement.js";

/**
 * **Le règlement hors de chez nous choisi à la passation** : le lieu, et pour
 * une application tierce, laquelle. Un `ThirdPartySettlement` n'existe que
 * sur `third_party_app` : la forme rend l'autre cas inexprimable.
 */
export type OutsideSettlement =
  | { readonly venue: "shop_till" | "shop_till_prepaid" | "billed_outside" }
  | { readonly venue: "third_party_app"; readonly app: ThirdPartySettlement };

/** Le règlement de la saisie du comptoir quand l'écran n'en dit rien : à la caisse, au retrait. */
export const SHOP_TILL_SETTLEMENT: OutsideSettlement = { venue: "shop_till" };
