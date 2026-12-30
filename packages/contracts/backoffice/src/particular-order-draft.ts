import { z } from "zod";

import {
  fulfillmentMethodSchema,
  fulfillmentWindowSchema,
  ITEM_LIMIT_OVERRIDE_REASON_MAX_LENGTH,
  ORDER_OFFER_NOTE_MAX_LENGTH,
  orderLineInputSchema,
  orderOfferNatureSchema,
  windowModeSchema,
  type OrderDraftSummaryContent,
} from "@lfd/contracts";

import type { CounterParticularCard } from "./counter-particular.js";

/**
 * **Le brouillon de la commande d'un particulier** — une saisie interrompue au
 * comptoir (`GET|PUT|DELETE /admin/counter/particular-order-drafts/:buyerUserId`).
 *
 * Comme celui des sociétés (`orderDraftPayloadSchema`) : tout est facultatif, on
 * garde des faits saisis, jamais un prix — la reprise et la passation recomposent
 * tout au catalogue du jour. Les textes sont gardés tels que tapés, même
 * incomplets. La commande d'un bon d'événement n'y entre pas : son bon la garde.
 */
export const particularOrderDraftPayloadSchema = z.object({
  fulfillmentMethod: fulfillmentMethodSchema.default("pickup"),
  pickupAddressId: z.string().trim().min(1).nullable().default(null),
  requestedDeliveryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ")
    .nullable()
    .default(null),
  /** Le créneau de retrait choisi ; `null` : pas encore. */
  requestedWindow: fulfillmentWindowSchema.nullable().default(null),
  /** L'adresse dictée d'une livraison, telle que tapée. */
  address: z
    .object({
      ligne1: z.string().max(200).default(""),
      /** Le complément ; absent des brouillons d'avant, donc vide. */
      ligne2: z.string().max(200).default(""),
      codePostal: z.string().max(20).default(""),
      ville: z.string().max(120).default(""),
    })
    .default({ ligne1: "", ligne2: "", codePostal: "", ville: "" }),
  /** L'heure de livraison telle que tapée, même incomplète ; `mode` absent : le réglage. */
  deliveryWindow: z
    .object({
      start: z.string().max(5).default(""),
      end: z.string().max(5).default(""),
      mode: windowModeSchema.optional(),
    })
    .default({ start: "", end: "" }),
  offerDelivery: z.boolean().default(false),
  note: z.string().max(2000).default(""),
  /** Le règlement hors de chez nous, tel que choisi. */
  settlement: z
    .object({
      mode: z.enum(["shop_till", "shop_till_prepaid", "third_party_app"]).default("shop_till"),
      /** L'application choisie, « Autre » compris ; `null` : pas encore. */
      appChoice: z.string().max(100).nullable().default(null),
      otherName: z.string().max(60).default(""),
      reference: z.string().max(80).default(""),
    })
    .default({ mode: "shop_till", appChoice: null, otherName: "", reference: "" }),
  /** « Offrir cette commande », et son motif en cours de saisie. */
  offering: z.boolean().default(false),
  offerNature: orderOfferNatureSchema.nullable().default(null),
  offerNote: z.string().max(ORDER_OFFER_NOTE_MAX_LENGTH).default(""),
  offerNotifiesCustomer: z.boolean().default(false),
  itemLimitOverrideReason: z.string().max(ITEM_LIMIT_OVERRIDE_REASON_MAX_LENGTH).default(""),
  /**
   * Le total TTC affiché à l'enregistrement, pour l'onglet « Brouillons » ;
   * `null` : aucun n'était calculé. Un souvenir : la reprise recompose.
   */
  estimatedTotalCents: z.number().int().nonnegative().nullable().default(null),
  lines: z.array(orderLineInputSchema).default([]),
});
export type ParticularOrderDraftPayload = z.infer<typeof particularOrderDraftPayloadSchema>;

/** Le brouillon relu, avec sa trace : quand, et par qui. */
export interface ParticularOrderDraftView extends ParticularOrderDraftPayload {
  readonly buyerUserId: string;
  readonly savedAt: string;
  /** `null` si la fiche staff n'est plus connue. */
  readonly savedByName: string | null;
}

/** Enveloppé, comme celui des sociétés : « pas de brouillon » est une réponse normale. */
export interface ParticularOrderDraftResponse {
  readonly draft: ParticularOrderDraftView | null;
}

/** L'essentiel d'un brouillon, pour une liste : comme celui d'une société, au total TTC. */
export interface ParticularOrderDraftSummaryContent extends Omit<
  OrderDraftSummaryContent,
  "estimatedPretaxCents"
> {
  readonly estimatedTotalCents: number | null;
}

/** Un brouillon en attente, sans ses articles : pour qui, quand, par qui. */
export interface ParticularOrderDraftSummaryView {
  /** La personne, telle que la recherche la montre : la choisir suffit à reprendre. */
  readonly person: CounterParticularCard;
  /** Ce que la saisie portait ; `null` : elle ne se relit plus. */
  readonly content: ParticularOrderDraftSummaryContent | null;
  readonly savedAt: string;
  readonly savedByName: string | null;
}
