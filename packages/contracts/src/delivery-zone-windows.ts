import { z } from "zod";

import { weekdaySchema, type FulfillmentWindow } from "./address.js";

/**
 * Contrat de fil de la **grille de fenêtres de livraison d'une zone**
 * (`GET|PUT /admin/delivery-zones/:id/windows`, plan
 * `documentation/livraisons/plan-fenetres-par-zone.md`).
 *
 * La zone choisit sa source : `commercial` (les fenêtres inscrites sur chaque
 * adresse, le défaut) ou `generated` (sa grille, découpée à pas constant). Le
 * mode — créneau ou échéance — reste celui de l'adresse : la même grille rend
 * l'un ou l'autre.
 */

/** Les sources possibles des fenêtres d'une zone. */
export const DELIVERY_WINDOW_SOURCES = ["commercial", "generated"] as const;
export type DeliveryWindowSource = (typeof DELIVERY_WINDOW_SOURCES)[number];
export const deliveryWindowSourceSchema = z.enum(DELIVERY_WINDOW_SOURCES);

const TIME_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/u;
const timeSchema = z.string().regex(TIME_HHMM, "heure attendue au format HH:MM");

/**
 * Une **règle** : une plage d'un jour (ou de tous, `weekday` nul), découpée à
 * pas constant. La forme seulement — la plage vide, le pas qui ne divise pas
 * et le chevauchement sont refusés par le domaine.
 */
export const deliveryZoneWindowRulePayloadSchema = z.object({
  weekday: weekdaySchema.nullable().default(null),
  startTime: timeSchema,
  endTime: timeSchema,
  slotMinutes: z.number().int().positive(),
  badge: z.string().nullable().default(null),
});
export type DeliveryZoneWindowRulePayload = z.infer<typeof deliveryZoneWindowRulePayloadSchema>;

/** La grille enregistrée **en bloc** : la source et toutes les règles. */
export const deliveryZoneWindowsPayloadSchema = z.object({
  source: deliveryWindowSourceSchema,
  rules: z.array(deliveryZoneWindowRulePayloadSchema),
});
export type DeliveryZoneWindowsPayload = z.infer<typeof deliveryZoneWindowsPayloadSchema>;

/**
 * La grille telle que rendue. Les règles restent servies quand la zone est
 * `commercial` : changer de source n'efface rien (D3).
 */
export interface DeliveryZoneWindowsView {
  readonly zoneId: string;
  readonly source: DeliveryWindowSource;
  readonly rules: readonly DeliveryZoneWindowRulePayload[];
}

/**
 * **Les fenêtres qu'on peut demander pour un code postal livré un jour donné**
 * (`GET /delivery-zones/windows?postalCode=…&day=YYYY-MM-DD`, lot Z3) — ce que
 * la boutique propose au choix de l'heure.
 *
 * - `commercial` : la zone laisse décider l'adresse (ses fenêtres inscrites),
 *   ou aucune zone ne couvre le code postal (`zoneId` nul) ;
 * - `generated` : la grille de la zone ce jour-là, et elle seule — la passation
 *   refuse toute autre fenêtre, pour le pro comme pour le particulier. Les deux
 *   rendus sont servis : le mode se résout côté écran comme à la passation
 *   (celui de l'adresse, sinon le global).
 */
export type DeliveryDayWindowsView =
  | { readonly zoneId: string | null; readonly source: "commercial" }
  | {
      readonly zoneId: string;
      readonly source: "generated";
      readonly slots: readonly FulfillmentWindow[];
      readonly deadlines: readonly string[];
    };

/**
 * **La source des fenêtres de la zone d'un code postal**
 * (`GET /admin/delivery-zones/window-sources?postalCodes=…`) — ce que la fiche
 * client lit pour griser les fenêtres du commercial qu'une zone générée
 * remplace. La zone se résout par la règle des frais, comme à la passation ;
 * `zoneId` nul = aucune zone ne couvre le code postal (`commercial`).
 */
export interface PostalCodeWindowSourceView {
  readonly postalCode: string;
  readonly zoneId: string | null;
  readonly source: DeliveryWindowSource;
}
