import { z } from "zod";

import type { DeliveryIncidentView } from "@lfd/contracts";
import type { OrderClientele } from "@lfd/contracts";

/**
 * **La composition des tournées d'un jour** — répartir les livraisons entre les
 * véhicules, puis ordonner chaque tournée
 * (`documentation/livraisons/tournees/plan-preparation-de-tournee.md`, lot 3, C1–C17).
 *
 * Ne porte que des RÉFÉRENCES : le détail d'un arrêt (adresse, fenêtre, contact,
 * procédure) est celui de la feuille de route, que l'écran relit au même moment
 * et joint par `orderId` (C16).
 */
export interface DeliveryRoundsDayView {
  /** Jour de service, `AAAA-MM-JJ`. */
  readonly day: string;
  readonly rounds: readonly DeliveryRoundView[];
  /**
   * Les livraisons du jour, non annulées, qui ne sont dans AUCUNE tournée
   * vivante. C'est là qu'arrivent les retardataires.
   */
  readonly unassigned: readonly DeliveryRoundOrderRef[];
  /**
   * Les problèmes signalés par les livreurs ce jour-là, toutes tournées
   * confondues — l'écran les pose sur la tournée et l'arrêt par `roundId` et
   * `stopId` (`a-la-porte.md`, § 3).
   */
  readonly incidents: readonly DeliveryIncidentView[];
}

/** Une tournée : un véhicule, un jour, un passage. */
export interface DeliveryRoundView {
  readonly id: string;
  readonly vehicleId: string;
  /** Le nom du véhicule, RECOPIÉ à la création : un renommage ne réécrit pas l'historique. */
  readonly vehicleName: string;
  /** 1, 2… — un véhicule peut faire plusieurs tournées dans la journée (Q13). */
  readonly passage: number;
  /** La version à renvoyer avec toute écriture : une composition changée entre-temps est refusée. */
  readonly version: number;
  /**
   * 🔴 Le véhicule a été retiré avant ce jour : un retrait et une affectation
   * simultanés ont pu passer tous les deux (C14). Signalé, jamais silencieux.
   */
  readonly vehicleRetired: boolean;
  /**
   * Partie le (lot 4, L4-C4), ou `null` : au dépôt. Partie, elle ne se compose
   * plus (I6) — l'écran la montre en lecture seule, et le serveur refuse.
   */
  readonly departedAt: string | null;
  /**
   * Rentrée le — « Tournée terminée » (`parcours-du-livreur.md`, PL2) : les
   * bacs vides sont rentrés. `null` tant qu'elle roule, ou au dépôt.
   */
  readonly returnedAt: string | null;
  /**
   * L'horaire PRÉVU par le calcul routier quand la proposition a été
   * appliquée (décision Hugo 2026-10-06), ou `null` : jamais calculé, ou
   * effacé parce que ses arrêts ont changé à la main depuis — un chiffre
   * périmé est pire qu'aucun. Une prévision, pas une mesure.
   */
  readonly planned: DeliveryRoundPlannedView | null;
  /**
   * Le livreur affecté (plan « Ma tournée », MT-D2 v2), ou `null`. Le nom est
   * LU dans l'annuaire, jamais copié.
   */
  readonly driver: DeliveryRoundDriverView | null;
  /** Les arrêts vivants, dans l'ordre de passage. */
  readonly stops: readonly DeliveryRoundStopView[];
  /**
   * La place du véhicule pour ce qui est composé (2026-10-07,
   * `inserer-avant-le-depart.md`), ou `null` : la tournée est partie. Un
   * AVERTISSEMENT, jamais un refus — une affectation à la main passe toujours.
   */
  readonly place: DeliveryRoundPlaceView | null;
  /**
   * Les arrêts de **transfert interne** de la tournée (plan du transfert
   * interne, lot T1, 2026-10-13) — « → Val Village · N commandes », sans
   * client ni adresse. Leurs positions s'intercalent dans la même séquence que
   * `stops`. Absent : aucun (et pour un serveur d'avant le lot).
   */
  readonly transferStops?: readonly DeliveryRoundTransferStopView[];
}

/** Un arrêt de transfert interne : un site servi, le nombre de ses commandes et réassorts. */
export interface DeliveryRoundTransferStopView {
  readonly stopId: string;
  readonly transferId: string;
  /** Le nom du site, figé à l'ouverture du transfert. */
  readonly siteLabel: string;
  /**
   * Le site servi, identifiant opaque du commerce (L1a) — l'écran y lit les
   * couleurs du retrait. Absent : vue d'avant le champ.
   */
  readonly siteId?: string;
  /** Dans la même séquence 1..n que les arrêts de commande. */
  readonly position: number;
  readonly orderCount: number;
  /**
   * Les réassorts qu'il porte (R3c) : un transfert de réassort seul porte 0
   * commande. Absent : serveur d'avant le champ.
   */
  readonly resupplyCount?: number;
}

/**
 * `fits` : tient. `over` : la part connue déborde déjà. `unverified` : la part
 * connue tient, mais des commandes n'ont ni bac ni estimation. `unmeasured` :
 * le véhicule n'a pas de cotes et la tournée porte des bacs.
 */
export type DeliveryRoundPlaceStatus = "fits" | "over" | "unverified" | "unmeasured";

export interface DeliveryRoundPlaceView {
  readonly status: DeliveryRoundPlaceStatus;
  /** Les commandes de la tournée dont la demande est inconnue. */
  readonly unknownOrders: number;
}

/** Départ et retour prévus (instants ISO), distance prévue en mètres entiers. */
export interface DeliveryRoundPlannedView {
  readonly departureAt: string;
  readonly returnAt: string;
  readonly meters: number;
}

/** Le livreur affecté à une tournée. */
export interface DeliveryRoundDriverView {
  readonly staffUserId: string;
  /** « Prénom Nom », ou `null` : la fiche n'existe plus, ou n'a pas de nom. */
  readonly name: string | null;
  /**
   * 🔴 `false` : il a PERDU l'un des deux droits d'un livreur
   * (`delivery_driving:write` ou `delivery_doorstep:write`, rôle et
   * dérogations ; audit 2026-10-07, B8) ou sa fiche est suspendue. L'écran dit
   * « livreur sans accès — réaffecter » ; le guard refuse de toute façon les
   * routes du droit qui lui manque.
   */
  readonly canDrive: boolean;
}

/**
 * Les membres du staff qu'on peut affecter à une tournée : ceux qui ont
 * EFFECTIVEMENT `delivery_driving:write` ET `delivery_doorstep:write` (rôle et
 * dérogations ; audit 2026-10-07, B8), fiche non suspendue — pas ceux qui
 * portent la clé `livreur` (MT-D2 v2).
 */
export interface DeliveryDriversView {
  readonly drivers: readonly DeliveryDriverView[];
}

export interface DeliveryDriverView {
  readonly staffUserId: string;
  readonly name: string;
}

/** Un arrêt de tournée. */
export interface DeliveryRoundStopView {
  readonly stopId: string;
  readonly orderId: string;
  /** Le numéro lisible — affiché même quand la feuille du jour ne connaît plus la commande. */
  readonly reference: string;
  /** 1..n, contigu. */
  readonly position: number;
  /**
   * Ce qui cloche, à retirer à la main (Q11) :
   * `cancelled` — la commande a été annulée ;
   * `not_this_day` — sa date de livraison n'est plus ce jour (voir `orderDay`) ;
   * `not_delivery` — elle est passée en retrait au comptoir.
   */
  readonly signals: readonly DeliveryRoundStopSignal[];
  /** Le jour demandé de la commande, aujourd'hui (`AAAA-MM-JJ`), ou `null`. */
  readonly orderDay: string | null;
  /**
   * Rapportée le (instant ISO) — « Rapporter » à la porte (B3, LB-Q2) ; absent
   * sinon. Une commande rapportée n'est jamais signalée `not_this_day` : on
   * la replace un autre jour sans toucher sa date demandée, qui reste celle du
   * commerce (`decisions-par-defaut-2026-10-02.md`, § 4, lot RL1).
   */
  readonly broughtBackAt?: string;
  /**
   * `true` : le véhicule de la tournée n'est pas autorisé sur la zone de la
   * commande (2026-10-06) — posée avant la restriction, ou glissée à la main.
   * Rien n'est défait ; absent sinon. Ce n'est pas un `signals` : la tournée
   * reste recomposable, et « tout recomposer » la replace dans sa zone.
   */
  readonly outOfZone?: boolean;
  /**
   * `pro` / `public`, lue au commerce à chaque lecture (plan
   * `commandes/back-office/tri-depart-et-couleurs.md`, L1a) — l'écran en tire la
   * couleur de la commande. Absent : inconnue (commande d'avant la
   * distinction, ou que le commerce ne connaît plus) — teinte neutre.
   */
  readonly clientele?: OrderClientele;
}

export type DeliveryRoundStopSignal = "cancelled" | "not_this_day" | "not_delivery";

/** Une commande à répartir. */
export interface DeliveryRoundOrderRef {
  readonly orderId: string;
  readonly reference: string;
  /**
   * Rapportée le (instant ISO) — « Rapporter » à la porte (B3, LB-Q2) ; absent
   * sinon. Une commande rapportée et pas encore replacée est « à répartir »
   * QUEL QUE SOIT le jour composé, et entre dans une tournée de n'importe quel
   * jour — sa date demandée reste celle du commerce
   * (`decisions-par-defaut-2026-10-02.md`, § 4, lot RL1).
   */
  readonly broughtBackAt?: string;
  /**
   * `true` : une commande sur stock, prise sur la vitrine, qui part **en vrac**
   * — sans bac, « Sur stock — en vrac ». Elle arrive souvent après la
   * composition : la marque la fait reconnaître. Absent : elle passe par les bacs.
   */
  readonly loose?: boolean;
}

const dayField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "jour attendu au format AAAA-MM-JJ");
const idField = (label: string) => z.string().trim().min(1, `${label} requis`);
const versionField = z.number().int().nonnegative();

/** Ouvrir une tournée : un véhicule actif ce jour-là. Le passage est attribué par le serveur. */
export const openDeliveryRoundPayloadSchema = z.object({
  day: dayField,
  vehicleId: idField("véhicule"),
});
export type OpenDeliveryRoundPayload = z.infer<typeof openDeliveryRoundPayloadSchema>;

/**
 * Affecter une commande à une tournée : elle s'ajoute en dernier, ou après
 * les `after` premiers arrêts — « Placer ici », la place suggérée (CA7).
 * Absent : en dernier, comme avant.
 */
export const assignDeliveryStopPayloadSchema = z.object({
  orderId: idField("commande"),
  version: versionField,
  after: z.number().int("rang entier attendu").nonnegative("rang positif attendu").optional(),
});
export type AssignDeliveryStopPayload = z.infer<typeof assignDeliveryStopPayloadSchema>;

/** Déplacer un arrêt vers une autre tournée du même jour (I7) : il s'ajoute en dernier. */
export const moveDeliveryStopPayloadSchema = z.object({
  toRoundId: idField("tournée de destination"),
  fromVersion: versionField,
  toVersion: versionField,
});
export type MoveDeliveryStopPayload = z.infer<typeof moveDeliveryStopPayloadSchema>;

/**
 * Réordonner : la liste COMPLÈTE des arrêts, dans le nouvel ordre. Le serveur
 * refuse ce qui n'est pas une permutation exacte des arrêts vivants (I2).
 */
export const reorderDeliveryRoundPayloadSchema = z.object({
  stopIds: z.array(idField("arrêt")).min(1, "au moins un arrêt"),
  version: versionField,
});
export type ReorderDeliveryRoundPayload = z.infer<typeof reorderDeliveryRoundPayloadSchema>;

/** Retirer un arrêt de sa tournée (Q11 : à la main). */
export const removeDeliveryStopPayloadSchema = z.object({
  version: versionField,
});
export type RemoveDeliveryStopPayload = z.infer<typeof removeDeliveryStopPayloadSchema>;

/**
 * « Supprimer la tournée » (décision de Hugo, 2026-10-26) : la version lue,
 * comme tout geste de composition. Rejoué sur une tournée déjà supprimée :
 * 204, sans effet.
 */
export const removeDeliveryRoundPayloadSchema = z.object({
  version: versionField,
});
export type RemoveDeliveryRoundPayload = z.infer<typeof removeDeliveryRoundPayloadSchema>;

/** Affecter un livreur à une tournée encore au dépôt (MT-D2). */
export const assignDeliveryDriverPayloadSchema = z.object({
  staffUserId: idField("livreur"),
  version: versionField,
});
export type AssignDeliveryDriverPayload = z.infer<typeof assignDeliveryDriverPayloadSchema>;

/** Retirer le livreur d'une tournée encore au dépôt. */
export const unassignDeliveryDriverPayloadSchema = z.object({
  version: versionField,
});
export type UnassignDeliveryDriverPayload = z.infer<typeof unassignDeliveryDriverPayloadSchema>;
