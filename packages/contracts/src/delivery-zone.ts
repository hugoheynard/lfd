import { z } from "zod";

import { cartAdjustmentSchema, type CartAdjustment } from "./cart-adjustment.js";
import type { CustomerAudience } from "./customer-audience.js";
import { deliveryPricingTermsSchema, type DeliveryPricingTerms } from "./delivery-pricing.js";
import type { DeliveryWindowSource } from "./delivery-zone-windows.js";

/**
 * Contrat de fil des **zones de livraison** — un **secteur** de codes postaux
 * (stations éloignées : Val d'Isère, Tignes…) portant un **frais de livraison** HT
 * ajouté au panier quand la commande est livrée vers ce secteur. Config **globale**
 * (pas par entreprise), éditée dans « Réglages → Retraits & livraisons ».
 *
 * Une zone couvre une **liste de préfixes** de code postal : un préfixe complet
 * (`73150`) matche un code exact, un préfixe court (`731`) matche tout le secteur
 * (Tarentaise). En cas de chevauchement, **le préfixe le plus long gagne** (le plus
 * spécifique) — cf. {@link longestMatchingPrefix}.
 */

/** Charge de création/édition d'une zone : préfixes de code postal, libellé, frais. */
export const deliveryZonePayloadSchema = z.object({
  postalPrefixes: z
    .array(
      z
        .string()
        .trim()
        .regex(/^\d{2,5}$/u, "2 à 5 chiffres"),
    )
    .min(1, "au moins un code postal"),
  label: z.string().trim().max(120).default(""),
  fee: cartAdjustmentSchema,
  /**
   * Les REMPLACEMENTS du réglage global, par audience (plan
   * `frais-et-livraison-offerte.md`). Facultatif : absent, une création
   * les laisse vides et une modification n'y touche pas ; présent, il les
   * remplace tous, `null` = la zone reprend le global. Lus par le calcul du
   * frais depuis 0b ; rendus par la vue ADMIN seule ({@link AdminDeliveryZoneView}) —
   * la route publique est inchangée jusqu'au 0c.
   */
  audienceTerms: deliveryPricingTermsSchema.optional(),
});
export type DeliveryZonePayload = z.infer<typeof deliveryZonePayloadSchema>;

/** Une zone de livraison telle que renvoyée. */
export interface DeliveryZoneView {
  readonly id: string;
  /** Les préfixes de code postal couverts (un `73150` exact, un `731` = secteur). */
  readonly postalPrefixes: readonly string[];
  readonly label: string;
  readonly fee: CartAdjustment;
}

/**
 * Une zone telle que le back-office la lit (`GET /admin/delivery-zones`, 0b) :
 * la vue publique, plus ses remplacements par audience.
 */
export interface AdminDeliveryZoneView extends DeliveryZoneView {
  readonly audienceTerms: DeliveryPricingTerms;
}

/**
 * Une ligne de la liste des zones du back-office (`GET /admin/delivery-zones`) :
 * la zone et ses remplacements, plus la source de ses fenêtres de livraison
 * (plan `plan-fenetres-par-zone.md`). Distincte d'{@link AdminDeliveryZoneView},
 * que le calcul du frais lit et qui n'a rien à faire de la source.
 */
export interface AdminDeliveryZoneListView extends AdminDeliveryZoneView {
  readonly windowSource: DeliveryWindowSource;
}

/**
 * Une zone telle que la route publique la sert à UNE clientèle
 * (`GET /delivery-zones?audience=b2b|b2c`, doc `frais-et-livraison-offerte.md`,
 * 0c) : `fee` y est le frais RÉSOLU pour cette clientèle (remplacement de la
 * zone, sinon réglage global, sinon ancien frais unique) — celui que le devis
 * facture —, et non plus l'ancien frais unique de la zone.
 *
 * `freeDeliveryThresholdCents` : le seuil HT résolu de la livraison offerte,
 * `null` = pas de livraison offerte. Aucun champ par clientèle : chaque
 * audience n'a que son information.
 */
export interface AudienceDeliveryZoneView extends DeliveryZoneView {
  readonly audience: CustomerAudience;
  readonly freeDeliveryThresholdCents: number | null;
}

/** Réponse de création d'une zone de livraison. */
export interface CreatedDeliveryZoneResponse {
  readonly id: string;
}

/**
 * Longueur du **plus long** préfixe de la liste qui préfixe `codePostal`, ou `-1`
 * si aucun. Sert à départager les zones (le préfixe le plus long, donc le plus
 * spécifique, gagne).
 */
export function longestMatchingPrefix(prefixes: readonly string[], codePostal: string): number {
  let best = -1;
  for (const prefix of prefixes) {
    if (codePostal.startsWith(prefix) && prefix.length > best) {
      best = prefix.length;
    }
  }
  return best;
}

/** Un compte qui a une adresse de livraison sous un code postal non couvert. */
export interface UncoveredPostalCodeCompany {
  readonly id: string;
  /** L'enseigne, ou la raison sociale à défaut. */
  readonly name: string;
}

/**
 * Un code postal d'adresse de livraison qu'**aucune** zone ne couvre
 * (`GET /admin/delivery-zones/uncovered-postal-codes`). Hors zone, une commande
 * livrée est refusée : ces comptes ne peuvent pas être livrés tant qu'un tarif
 * n'est pas posé. `companies` en montre au plus {@link UNCOVERED_POSTAL_CODE_COMPANIES_SHOWN} ;
 * `companyCount` les compte tous.
 */
export interface UncoveredPostalCodeView {
  readonly postalCode: string;
  /** Les villes saisies sous ce code, sans doublon, triées. */
  readonly cities: readonly string[];
  readonly companyCount: number;
  readonly companies: readonly UncoveredPostalCodeCompany[];
}

/** Combien de comptes une ligne de {@link UncoveredPostalCodeView} nomme, au plus. */
export const UNCOVERED_POSTAL_CODE_COMPANIES_SHOWN = 3;
