import { z } from "zod";

import { type GpsPoint, gpsPointSchema } from "@lfd/contracts";
import { type PickupAddressView, pickupDiscountAudiencesSchema } from "@lfd/contracts";

/**
 * **Les sites** — nos lieux, leurs rôles et leurs couleurs (doc
 * `documentation/sites/sites.md`,
 * §1, lot S1, 2026-10-13). Un site EST l'ancien point de retrait, élargi :
 * même identifiant, mêmes champs, plus ce qui suit.
 *
 * Ces schémas ne tiennent que la FORME. Les règles — un site servi par
 * transfert remet, un site qui expédie est sur place, une couleur posée ne
 * s'efface pas, un site qui expédie a un point GPS — sont celles de l'agrégat `Site`.
 */

/** D'où vient la marchandise : fabriquée sur place, ou arrivée par transfert. */
export const siteSupplySchema = z.enum(["on_site", "transfer"]);
export type SiteSupply = z.infer<typeof siteSupplySchema>;

/** Le transfert vers ce site : dans une tournée pro du jour, ou dédié. */
export const siteTransferModeSchema = z.enum(["integrated", "dedicated"]);
export type SiteTransferMode = z.infer<typeof siteTransferModeSchema>;

/**
 * Une couleur LIBRE (Hugo, 2026-10-13), `#rrggbb`. Le serveur la rend en
 * minuscules. Aucune teinte n'est refusée (Hugo, 2026-10-13).
 */
export const siteColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/u, "couleur attendue : #rrggbb");

/** Les rôles d'un site et leurs réglages, enregistrés en bloc. */
export const siteRolesPayloadSchema = z.object({
  /** Il remet des commandes à des clients (retrait). */
  pickup: z.boolean(),
  /**
   * À quelles clientèles il remet (Hugo, 2026-10-15) — lu seulement si
   * `pickup`. **Absent = inchangé** : le champ arrive sur un contrat servi, et
   * un onglet ouvert avant lui ne doit pas rouvrir un site réservé.
   */
  pickupAudiences: pickupDiscountAudiencesSchema.optional(),
  supply: siteSupplySchema,
  /** Livraisons et transferts peuvent en partir. */
  deliveryDeparture: z.boolean(),
  /**
   * On peut y consommer sur place — une salle (Hugo, 2026-10-17). **Absent =
   * inchangé**, comme `pickupAudiences` : le champ arrive sur un contrat servi.
   * Ne fixe aucun taux ; une grille de tables n'existe que sur un tel site.
   */
  eatIn: z.boolean().optional(),
  transferMode: siteTransferModeSchema,
  /** La mise en place au comptoir après le colisage, en minutes. */
  counterSetupMinutes: z.number().int(),
  /**
   * Le point GPS, saisi SOUS « Livraison » et nulle part ailleurs (Hugo,
   * 2026-10-13) : il voyage avec les rôles pour que « cocher Livraison et poser
   * le point » soit jugé en une seule écriture. **Absent = inchangé**, `null`
   * l'efface — refusé si le site expédie.
   */
  gps: gpsPointSchema.nullable().optional(),
});
export type SiteRolesPayload = z.infer<typeof siteRolesPayloadSchema>;

/** Les couleurs, enregistrées en bloc ; `null` = pas encore saisie. */
export const siteColorsPayloadSchema = z.object({
  pickupColorB2b: siteColorSchema.nullable(),
  pickupColorB2c: siteColorSchema.nullable(),
  deliveryColorB2b: siteColorSchema.nullable(),
  deliveryColorB2c: siteColorSchema.nullable(),
  /**
   * La teinte des réassorts que ce site reçoit (Hugo, 2026-10-22). **Absent =
   * inchangé** : le champ arrive sur un contrat servi, et un onglet ouvert
   * avant lui ne doit pas l'effacer. `null` la retire.
   */
  resupplyColor: siteColorSchema.nullable().optional(),
  /**
   * La couleur du transfert vers ce site (Hugo, 2026-10-25) : la bordure de
   * l'encadré de ses retraits au colisage. **Absent = inchangé**, comme
   * `resupplyColor`. `null` = la couleur de livraison.
   */
  transferColor: siteColorSchema.nullable().optional(),
});
export type SiteColorsPayload = z.infer<typeof siteColorsPayloadSchema>;

/** Un site tel que l'écran des réglages le lit — archivés compris. */
export interface SiteView extends StoredSiteView {
  /**
   * Ce site est le départ des tournées aujourd'hui, tel que la livraison le
   * résout (Hugo, 2026-10-13). On ne lui retire pas « Livraison ».
   */
  readonly isDeparture: boolean;
}

/** Un site tel que la base le porte, sans ce que la livraison en dit. */
export interface StoredSiteView
  extends
    PickupAddressView,
    Omit<SiteRolesPayload, "pickupAudiences" | "eatIn">,
    SiteColorsPayload {
  /** Toujours rendu : `false` = aucune salle. */
  readonly eatIn: boolean;
  /** Toujours rendu : `null` = aucune teinte, le réassort reste gris. */
  readonly resupplyColor: string | null;
  /** Toujours rendu : `null` = la couleur de livraison. */
  readonly transferColor: string | null;
  /** Toujours rendu : `null` = pas saisi (le trajet ne se calcule pas sans lui). */
  readonly gps: GpsPoint | null;
  /** ISO 8601, ou `null` : un site archivé n'est plus proposé. */
  readonly archivedAt: string | null;
}

/**
 * **Une entrée de la palette de la logistique** — ce qu'un écran du colisage,
 * des tournées, du chargement ou de « Ma tournée » lit d'un site pour peindre
 * une commande (plan `commandes/back-office/tri-depart-et-couleurs.md`, L1a).
 *
 * Lecture SEULE, sans `lfc_site_settings` : ni adresse, ni heures, ni remise.
 * `supply` nomme un retrait servi par transfert (« Transfert Val Village ») ;
 * `isDeparture` désigne le site dont les couleurs de livraison peignent TOUTES
 * les livraisons — un seul départ aujourd'hui. Les archivés y sont : une
 * commande déjà passée garde son site.
 */
export interface SitePaletteEntryView extends SiteColorsPayload {
  /** Toujours rendu : `null` = aucune teinte de réassort. */
  readonly resupplyColor: string | null;
  /** Toujours rendu : `null` = l'encadré du transfert prend la couleur de livraison. */
  readonly transferColor: string | null;
  readonly id: string;
  readonly label: string;
  readonly supply: SiteSupply;
  readonly isDeparture: boolean;
}

/** `GET admin/sites/palette`. */
export interface SitePaletteView {
  readonly sites: readonly SitePaletteEntryView[];
}
