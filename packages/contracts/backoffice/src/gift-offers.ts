import { z } from "zod";

/**
 * **Les offres cadeau** — ce que l'équipe crée et suit
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, § 2 bis). Ce contrat
 * ne valide que la **forme** : un seuil sous ce qui est engagé, une fin avant le
 * début, une offre archivée sont tenus par l'agrégat `GiftOffer`.
 *
 * Routes (surface `lfc_order_gifts`) :
 *
 * - `GET  /admin/gift-offers` → `GiftOfferView[]` (archivées comprises)
 * - `GET  /admin/gift-offers/:id` → `GiftOfferView`
 * - `POST /admin/gift-offers` ← `GiftOfferPayload` → `{ id }`
 * - `PUT  /admin/gift-offers/:id` ← `GiftOfferPayload`
 * - `PUT  /admin/gift-offers/:id/pause`, `/resume`, `/archive`
 */

/** Les trois clientèles d'une offre. */
export const GIFT_OFFER_AUDIENCES = ["pro", "public", "both"] as const;
export type GiftOfferAudience = (typeof GIFT_OFFER_AUDIENCES)[number];

/** Un instant ISO **avec** son décalage : un instant sans fuseau ne dit pas quand. */
const instantSchema = z.iso.datetime({ offset: true });

/** Une pièce par article éligible (une bouteille par galette), ou une par commande. */
export const GIFT_OFFER_RULES = ["per_item", "per_order"] as const;
export type GiftOfferRule = (typeof GIFT_OFFER_RULES)[number];

/**
 * Créer une offre, ou la réécrire en entier : les mêmes champs. L'article et la
 * règle ne changent plus une fois l'offre engagée.
 */
export const giftOfferPayloadSchema = z.strictObject({
  /** L'article offert : un article normal du catalogue, vendu à la pièce. */
  itemSku: z.string(),
  rule: z.enum(GIFT_OFFER_RULES),
  /** Le seuil, en COMMANDES — pas en pièces. */
  orderLimit: z.number().int(),
  /** Le maximum de pièces offertes, toutes commandes ensemble ; `null` = aucun. */
  maxGifts: z.number().int().nullable(),
  audience: z.enum(GIFT_OFFER_AUDIENCES),
  /** La clé de l'opération datée dont les articles donnent droit au cadeau. */
  operationKey: z.string(),
  startsAt: instantSchema,
  /** `null` = sans fin. */
  endsAt: instantSchema.nullable(),
});
export type GiftOfferPayload = z.infer<typeof giftOfferPayloadSchema>;

/** Ce qu'une création rend. */
export interface GiftOfferCreated {
  readonly id: string;
}

/**
 * L'état d'une offre à l'horloge du serveur. `exhausted` : ouverte, mais le
 * seuil est atteint — une commande annulée la rouvre.
 */
export type GiftOfferState = "archived" | "paused" | "scheduled" | "ended" | "exhausted" | "open";

/**
 * Où en est une offre. Les commandes annulées n'y sont plus ; une commande née
 * d'un reliquat ne compte pas une seconde fois.
 */
export interface GiftOfferTally {
  /** Les commandes qui portent le cadeau. */
  readonly engagedOrders: number;
  /** Parmi elles, celles payées ou sans rien à payer. */
  readonly paidOrders: number;
  readonly remainingOrders: number;
  /** Les pièces offertes par les commandes engagées. */
  readonly engagedGifts: number;
  /** `null` : l'offre n'a pas de maximum de cadeaux. */
  readonly remainingGifts: number | null;
}

/** Une offre telle que l'équipe la lit. */
export interface GiftOfferView {
  readonly id: string;
  readonly itemSku: string;
  /** Le nom de l'article aujourd'hui ; `null` s'il n'est plus au catalogue. */
  readonly itemName: string | null;
  readonly rule: GiftOfferRule;
  readonly orderLimit: number;
  readonly maxGifts: number | null;
  readonly audience: GiftOfferAudience;
  readonly operationKey: string;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly pausedAt: string | null;
  readonly archivedAt: string | null;
  readonly state: GiftOfferState;
  readonly tally: GiftOfferTally;
  /** Un `StaffUser.id`. */
  readonly createdBy: string;
  readonly createdAt: string;
}
