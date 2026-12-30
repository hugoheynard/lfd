import { z } from "zod";

import {
  deliveryAddressIssue,
  expectedTotalCentsSchema,
  hasAddressWhenDelivered,
  hasPickupPointWhenPickedUp,
  itemLimitOverrideReasonSchema,
  orderContentShape,
  pickupPointIssue,
} from "@lfd/contracts";
import { hasWindowWhenPickedUp, pickupWindowIssue, type WindowMode } from "@lfd/contracts";

/**
 * Contrat de fil de la **commande d'un particulier notée au comptoir**, à
 * régler à la caisse de la boutique
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 4–5).
 *
 * Le règlement se fait toujours hors de chez nous : `settlement` dit où
 * (`commande-particulier-reglee-en-boutique.md`, § 8.1–8.2) — à la caisse de la
 * boutique au retrait (`shop_till`, le défaut quand le champ manque), déjà à
 * la caisse (`shop_till_prepaid`), ou par une application tierce
 * (`third_party_app` : l'application de la liste, ou « Autre » et son nom ; sa référence). Le contrat ne tient que la
 * forme ; longueurs et blancs sont jugés par le domaine. Ni société, ni
 * origine de saisie, ni marque d'approvisionnement : le serveur les pose. L'acheminement
 * reste au contrat parce que c'est la forme commune des paniers ; le domaine
 * refuse la livraison d'une commande à payer au retrait, en la nommant.
 */
/** Le règlement hors de chez nous choisi à la saisie du comptoir. */
export const counterParticularSettlementSchema = z.discriminatedUnion("venue", [
  z.strictObject({ venue: z.literal("shop_till") }),
  z.strictObject({ venue: z.literal("shop_till_prepaid") }),
  z.strictObject({
    venue: z.literal("third_party_app"),
    /**
     * L'application choisie dans la liste réglable (`GET admin/third-party-apps`) :
     * le serveur en copie le nom, `appName` est alors ignoré.
     */
    appId: z.string().trim().min(1, "application requise").optional(),
    /**
     * « Autre » : le nom écrit à la main (1 à 60 caractères), refusé s'il est
     * celui d'une application de la liste. Requis sans `appId`.
     */
    appName: z.string().optional(),
    /** La référence que l'application donne à la commande ; facultative, se complète plus tard. */
    orderReference: z.string().nullable().optional(),
  }),
  /**
   * « Facturée hors de l'application » : la commande d'un événement, que son
   * organisateur facture. Elle n'existe qu'avec le bon de l'atelier, auquel elle se
   * rattache dans la même transaction (`evenements/plan-bons-de-commande.md`, § 5.3).
   */
  z.strictObject({
    venue: z.literal("billed_outside"),
    eventId: z.string().trim().min(1, "événement requis"),
    eventPurchaseOrderId: z.string().trim().min(1, "bon de commande requis"),
  }),
]);
export type CounterParticularSettlement = z.infer<typeof counterParticularSettlementSchema>;

const counterParticularOrderEntryShape = {
  /** La fiche choisie à la recherche du comptoir — un particulier, vérifié au serveur. */
  buyerUserId: z.string().trim().min(1, "client requis"),
  /** Absent : à la caisse de la boutique, au retrait — ce que l'écran d'avant envoie. */
  settlement: counterParticularSettlementSchema.optional(),
  /** « Offrir la livraison » (Hugo, 2026-12-29) : le frais de la zone à 0 €. Sans effet sur un retrait. */
  offerDelivery: z.literal(true).optional(),
  ...orderContentShape,
};

/** Ce que reçoit l'estimation : la passation, sans le total vu. */
export const counterParticularOrderEstimatePayloadSchema = z
  .object(counterParticularOrderEntryShape)
  .refine(hasAddressWhenDelivered, deliveryAddressIssue())
  .refine(hasPickupPointWhenPickedUp, pickupPointIssue())
  .refine(hasWindowWhenPickedUp, pickupWindowIssue());
export type CounterParticularOrderEstimatePayload = z.infer<
  typeof counterParticularOrderEstimatePayloadSchema
>;

/** Ce que reçoit la passation : le panier et le total TTC que l'estimation a montré. */
export const counterParticularOrderPayloadSchema = z
  .object({
    ...counterParticularOrderEntryShape,
    /** Pourquoi l'équipe passe outre la limite d'un produit ; exigé si une limite l'est. */
    itemLimitOverrideReason: itemLimitOverrideReasonSchema.optional(),
    expectedTotalCents: expectedTotalCentsSchema,
  })
  .refine(hasAddressWhenDelivered, deliveryAddressIssue())
  .refine(hasPickupPointWhenPickedUp, pickupPointIssue())
  .refine(hasWindowWhenPickedUp, pickupWindowIssue());
export type CounterParticularOrderPayload = z.infer<typeof counterParticularOrderPayloadSchema>;

/**
 * L'équipe peut-elle livrer un particulier ? — ce que le comptoir lit, sans le
 * droit de lire les réglages.
 */
export interface CounterParticularDeliveryView {
  readonly open: boolean;
  /** Une tranche, ou une heure limite seule : ce que la saisie doit demander. */
  readonly windowMode: WindowMode;
}

/** La référence que l'application tierce donne à la commande, notée après coup. */
export const counterThirdPartyReferencePayloadSchema = z.strictObject({
  orderReference: z.string(),
});
export type CounterThirdPartyReferencePayload = z.infer<
  typeof counterThirdPartyReferencePayloadSchema
>;

/** Ce que la passation rend : la commande, et son TTC (à encaisser au retrait pour `shop_till`). */
export interface CounterParticularPlacedOrderResponse {
  readonly id: string;
  readonly orderNumber: string;
  readonly totalCents: number;
}
