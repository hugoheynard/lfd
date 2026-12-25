import type { OrderClientele } from "@lfd/contracts";

import { InvalidGiftAudienceError } from "../errors/gift-offer-errors.js";

/** **À qui l'offre s'adresse.** `both` n'est pas une troisième population. */
export const GIFT_AUDIENCES = ["pro", "public", "both"] as const;
export type GiftAudience = (typeof GIFT_AUDIENCES)[number];

/** @throws {InvalidGiftAudienceError} la valeur n'est pas l'une des trois. */
export function giftAudience(raw: string): GiftAudience {
  const found = GIFT_AUDIENCES.find((audience) => audience === raw);
  if (found === undefined) {
    throw new InvalidGiftAudienceError(raw);
  }
  return found;
}

/** L'offre s'adresse-t-elle à la clientèle de cette commande ? */
export function reaches(audience: GiftAudience, clientele: OrderClientele): boolean {
  return audience === "both" || audience === clientele;
}
