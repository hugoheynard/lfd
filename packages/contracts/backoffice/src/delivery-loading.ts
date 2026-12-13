import { z } from "zod";

import type { DeliveryOrderRoundPlaceView } from "./delivery-packing.js";
import type { OrderClientele } from "@lfd/contracts";

/**
 * **Le chargement, véhicule par véhicule** — les bacs déclarés, leur
 * chargement, et le départ qui gèle une tournée
 * (`documentation/livraisons/tournees/plan-preparation-de-tournee.md`, lot 4, v4 :
 * L4-C11 à L4-C21 ; lot 4 bis, v2-4 et v2-6, tranche B).
 *
 * Tout part en BAC, et on scanne le bac (Hugo, 2026-09-29) : l'unité scannée
 * est un bac ENTIER, ou une MOITIÉ de bac cloisonné — un QR chacun. Les sacs
 * posés dedans ne sont qu'un compte informatif, imprimé sur l'étiquette.
 *
 * Un bac naît quand on le DÉCLARE (L4-C16) ; l'imprimer est une lecture. Le bac
 * appartient à la commande, son chargement appartient à l'arrêt (L4-C18).
 *
 * 🔴 Il se déclare et se partage au **poste de colisage** (`admin/packing/…`,
 * `packing-containers.ts`), qui passe par `BinDesk`. Les routes de la
 * livraison `POST colisage/bacs` et `POST colisage/bacs/partage`, et leurs
 * schémas, sont retirés le 2026-10-10 (`documentation/colisage/colisage.md`
 * §9, voie (b)).
 *
 * Routes (`admin/delivery/…`, sous `delivery_loading`) :
 *
 * - `GET colisage/bacs?commande=` → {@link DeliveryOrderBinsView} ;
 * - `GET colisage/bacs/:binId` → {@link DeliveryBinDetailView} (le QR ouvert) ;
 * - `POST colisage/bacs/:binId/annulation` → 204 ;
 * - `GET chargement?jour=` → {@link DeliveryLoadingDayView} ;
 * - `GET chargement/:roundId` → {@link DeliveryLoadingRoundView} ;
 * - `POST chargement/:roundId/bacs` ({@link LoadDeliveryBinPayload}) → 204 ;
 * - `POST chargement/:roundId/bacs/:binId/dechargement` → 204 ;
 * - `POST tournees/:roundId/depart` ({@link DepartDeliveryRoundPayload}) → 204.
 *
 * Les routes `…/sacs` et `…/sac/:id` du lot 4 n'existent plus : le lot 4 n'a
 * jamais été servi en production (v2-6), le renommage est franc.
 */

/** Au plus tant de bacs entiers par déclaration. */
export const DELIVERY_BINS_PER_DECLARATION_MAX = 20;
/** Au plus tant de sacs posés dans un bac. */
export const DELIVERY_BIN_INNER_BAGS_MAX = 50;

/** Une moitié de bac cloisonné. `null` ailleurs = un bac entier. */
export const deliveryBinHalfSchema = z.enum(["left", "right"]);
export type DeliveryBinHalf = z.infer<typeof deliveryBinHalfSchema>;

/** Le type d'un bac déclaré, tel qu'on l'imprime. Archivé : toujours lisible (v2-7). */
export interface DeliveryBinTypeRef {
  readonly id: string;
  readonly name: string;
  readonly isotherm: boolean;
  readonly archived: boolean;
}

/** L'autre commande d'un bac partagé — ce qu'imprime « partagé avec … ». */
export interface DeliveryBinPartnerView {
  readonly binId: string;
  readonly orderId: string;
  readonly reference: string;
  readonly customerLabel: string;
}

/** Un bac déclaré — entier, ou une moitié. */
export interface DeliveryBinView {
  readonly binId: string;
  /** Six caractères, Crockford base 32 : ce qu'on tape quand le QR est illisible. */
  readonly code: string;
  /**
   * La commande du bac ; `null` pour un bac de TRANSFERT interne (lot T3,
   * 2026-10-13) — ses commandes y sont en sacs, voir `transfer`.
   */
  readonly orderId: string | null;
  /**
   * Le transfert interne qui porte ce bac (lot T3), ou `null` / absent pour
   * un bac de commande. `reference` vaut alors « → <site> », et
   * `customerLabel` le nom du site.
   */
  readonly transfer?: DeliveryBinTransferRef | null | undefined;
  readonly reference: string;
  /** L'enseigne, ou la raison sociale — ce qu'on lit sur l'étiquette. */
  readonly customerLabel: string;
  /** Rang du bac parmi les bacs non annulés de son propriétaire, 1..n. `null` s'il est annulé. */
  readonly index: number | null;
  /** Nombre de bacs non annulés de son propriétaire (une moitié compte pour un). */
  readonly total: number;
  readonly voidedAt: string | null;
  readonly binType: DeliveryBinTypeRef;
  /** `null` = bac entier. */
  readonly half: DeliveryBinHalf | null;
  /** Le bac physique d'une moitié, partagé par ses deux moitiés ; `null` pour un bac entier. */
  readonly physicalBinId: string | null;
  /** Les sacs posés dedans pour CETTE commande — informatif. */
  readonly innerBags: number;
  /** L'autre moitié NON annulée du même bac physique, si elle est à une autre commande. */
  readonly sharedWith: DeliveryBinPartnerView | null;
  /**
   * 🔴 **À refaire** (v2-4) : bac partagé dont les deux commandes ne sont plus
   * dans la même tournée vivante à des arrêts consécutifs. CALCULÉ à la
   * lecture, jamais écrit ; « Partir » refuse l'arrêt. Toujours `false` pour
   * un bac non partagé.
   */
  readonly toRedo: boolean;
}

/** Le transfert interne d'un bac de transfert (lot T3). */
export interface DeliveryBinTransferRef {
  readonly transferId: string;
  /** Le nom du site servi, figé à l'ouverture du transfert. */
  readonly siteLabel: string;
}

/**
 * **Les bacs d'un transfert interne** (lot T3, 2026-10-13) — la page
 * d'étiquettes du transfert : `GET admin/delivery/loading/transfers/
 * :transferId/bins`, sous `delivery_loading:read`. Annulés compris.
 */
export interface DeliveryTransferBinsView {
  readonly transferId: string;
  readonly siteLabel: string;
  readonly day: string;
  readonly bins: readonly DeliveryBinView[];
}

/**
 * **Déclarer les bacs d'un transfert interne** au chargement (lot T3, Q-T4
 * révisée par Hugo le 2026-10-13) : `count` bacs ENTIERS d'un type, les sacs
 * des commandes du site dedans. `POST admin/delivery/loading/transfers/
 * :transferId/bins`, sous `delivery_loading:write` → 201 `{ binIds }`. Le
 * domaine revérifie les bornes ; le contrat n'en tient que la forme.
 */
export const declareTransferBinsPayloadSchema = z.object({
  binTypeId: z.string().trim().min(1, "type de bac requis"),
  count: z.number().int().min(1).max(DELIVERY_BINS_PER_DECLARATION_MAX),
  innerBags: z.number().int().min(0).max(DELIVERY_BIN_INNER_BAGS_MAX),
});
export type DeclareTransferBinsPayload = z.infer<typeof declareTransferBinsPayloadSchema>;

/** Les bacs déclarés, dans l'ordre : leurs identifiants (ceux des QR). */
export interface DeclaredTransferBinsView {
  readonly binIds: readonly string[];
}

/** Les bacs d'une commande — pour le colisage et la page d'étiquettes imprimable. */
export interface DeliveryOrderBinsView {
  readonly orderId: string;
  readonly reference: string;
  readonly bins: readonly DeliveryBinView[];
  /**
   * La tournée vivante de la commande et la position de son arrêt, ou `null`
   * hors tournée — l'étiquette les imprime en gros pour poser le bac dans la
   * pièce (`decisions-par-defaut-2026-10-02.md`, lot PC3).
   */
  readonly round: DeliveryOrderRoundPlaceView | null;
  /**
   * Ce qui range la commande dans sa catégorie de couleur — l'étiquette
   * imprime un carré de cette couleur (plan
   * `commandes/back-office/tri-depart-et-couleurs.md`, L1b), lue à chaque lecture.
   * Absents : commande inconnue du commerce, clientèle inconnue, ou retrait
   * sans site — aucun carré.
   */
  readonly fulfillmentMethod?: "pickup" | "delivery";
  readonly clientele?: OrderClientele;
  readonly siteId?: string;
}

/**
 * **Ce qu'on voit en ouvrant le QR d'un bac** (`/livraison/bac/{binId}` côté
 * écran). Une LECTURE : ouvrir ne charge rien (L4-C13) ; « Charger » est un geste.
 */
export interface DeliveryBinDetailView {
  readonly bin: DeliveryBinView;
  /** La tournée vivante qui porte la commande, ou `null` : « à répartir d'abord ». */
  readonly round: {
    readonly roundId: string;
    readonly day: string;
    readonly vehicleName: string;
    readonly passage: number;
    readonly departedAt: string | null;
  } | null;
  /** Chargé dans CETTE tournée, le, ou `null`. */
  readonly loadedAt: string | null;
}

/** L'état d'un arrêt au chargement. */
export type DeliveryLoadingStopState =
  /** 🔴 aucun bac non annulé : « Partir » le refuse (L4-C17). */
  | "unlabelled"
  /** des bacs restent à charger. */
  | "partial"
  /** tous ses bacs non annulés sont chargés. */
  | "loaded";

/** Un bac d'un arrêt, vu du dépôt. */
export interface DeliveryLoadingBinView {
  readonly binId: string;
  readonly code: string;
  readonly index: number;
  readonly binTypeName: string;
  readonly half: DeliveryBinHalf | null;
  readonly innerBags: number;
  /** Référence de l'autre commande d'un bac partagé, ou `null`. */
  readonly sharedWithReference: string | null;
  /** 🔴 bac partagé à refaire : « Partir » refuse l'arrêt (v2-4). */
  readonly toRedo: boolean;
  readonly loadedAt: string | null;
}

/** Un arrêt vu du dépôt. */
export interface DeliveryLoadingStopView {
  readonly stopId: string;
  readonly orderId: string;
  readonly reference: string;
  readonly customerLabel: string;
  readonly position: number;
  readonly state: DeliveryLoadingStopState;
  readonly bins: readonly DeliveryLoadingBinView[];
  /**
   * `pro` / `public`, lue au commerce à chaque lecture (plan
   * `commandes/back-office/tri-depart-et-couleurs.md`, L1a) — l'écran en tire la
   * couleur de la commande. Absent : inconnue (commande d'avant la
   * distinction, ou que le commerce ne connaît plus) — teinte neutre.
   */
  readonly clientele?: OrderClientele;
  /**
   * `true` : une commande sur stock, prise sur la vitrine, qui part **en vrac**
   * — sans bac, « à mettre dans le camion ». Sans bac non annulé, son `state`
   * est `loaded` : « Partir » ne l'attend pas. Absent : elle passe par les bacs.
   */
  readonly loose?: boolean;
}

/** **Le chargement d'une tournée** — ce qui manque encore à CE véhicule. */
export interface DeliveryLoadingRoundView {
  readonly roundId: string;
  readonly day: string;
  readonly vehicleName: string;
  readonly passage: number;
  /** La version de la tournée, à renvoyer avec « Partir ». */
  readonly version: number;
  /** Partie le, ou `null`. Partie : plus rien ne se compose ni ne se charge (I6). */
  readonly departedAt: string | null;
  readonly stops: readonly DeliveryLoadingStopView[];
  /**
   * Les arrêts de **transfert interne** (lot T1, 2026-10-13) : les bacs du
   * TRANSFERT (lot T3, Q-T4 révisée — les commandes du site y sont en sacs),
   * puis ceux que ses commandes avaient reçus avant T3, à charger sur UN
   * arrêt. « Partir » exige au moins un bac. Leurs positions s'intercalent avec `stops`. Absent : aucun.
   */
  readonly transferStops?: readonly DeliveryLoadingTransferStopView[];
}

/** Un arrêt de transfert interne vu du dépôt. */
export interface DeliveryLoadingTransferStopView {
  readonly stopId: string;
  readonly transferId: string;
  /** Le nom du site, figé à l'ouverture du transfert. */
  readonly siteLabel: string;
  /**
   * Le site servi, identifiant opaque du commerce (L1a) — l'écran y lit les
   * couleurs du retrait. Absent : vue d'avant le champ.
   */
  readonly siteId?: string;
  readonly position: number;
  readonly state: DeliveryLoadingStopState;
  readonly bins: readonly DeliveryLoadingBinView[];
  /**
   * Les réassorts « au plus tôt » (R4c) rangés dans ce transfert APRÈS son
   * dernier bac chargé : le transfert est encore au dépôt, il les emporte,
   * mais il leur faut sans doute un bac de plus — l'écran le dit. Absent ou
   * 0 : rien d'arrivé depuis le chargement (ou rien de chargé encore).
   */
  readonly resuppliesAfterLoading?: number;
}

/** Une tournée du jour, vue du dépôt — de quoi choisir le véhicule à charger. */
export interface DeliveryLoadingRoundSummaryView {
  readonly roundId: string;
  readonly vehicleName: string;
  readonly passage: number;
  /** Partie le, ou `null`. */
  readonly departedAt: string | null;
  /** Les arrêts vivants de la tournée. */
  readonly stops: number;
  /** Parmi eux, ceux dont tous les bacs non annulés sont chargés (`loaded`, L4-C17). */
  readonly loadedStops: number;
  /** Parmi eux, ceux qui portent un bac partagé à refaire (v2-4). */
  readonly stopsWithBinToRedo: number;
}

/**
 * **Les tournées d'un jour, vues du dépôt** (`GET admin/delivery/loading?day=`)
 * — sous `delivery_loading:read`, pour que l'écran de chargement ne demande pas
 * aussi le droit de composer.
 */
export interface DeliveryLoadingDayView {
  readonly day: string;
  /** Véhicule par véhicule (ordre de la flotte), puis par passage — l'ordre de la composition. */
  readonly rounds: readonly DeliveryLoadingRoundSummaryView[];
}

/**
 * Charger un bac (ou une moitié) dans une tournée : par son identifiant (QR)
 * ou par son code court (tapé). Exactement l'un des deux.
 */
export const loadDeliveryBinPayloadSchema = z.union([
  z.object({ binId: z.string().trim().min(1, "bac requis") }),
  z.object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[0-9A-HJKMNP-TV-Z]{6}$/u, "code de bac : six caractères"),
  }),
]);
export type LoadDeliveryBinPayload = z.infer<typeof loadDeliveryBinPayloadSchema>;

/** Partir : la version de la tournée lue au chargement. */
export const departDeliveryRoundPayloadSchema = z.object({
  version: z.number().int().nonnegative(),
});
export type DepartDeliveryRoundPayload = z.infer<typeof departDeliveryRoundPayloadSchema>;
