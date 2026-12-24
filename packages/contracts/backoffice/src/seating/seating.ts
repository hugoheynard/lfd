/**
 * **Le plan de table** (`documentation/folie-event/plan-de-table.md`, § 9 et
 * § 10) : ce que l'équipe lit et envoie sur `/seating`. Aucun mot de
 * billetterie : le plan porte sur un SUJET opaque (une séance pour Folie
 * Event), et la salle sur un LIEU opaque.
 */

import type { SeatingCelebrationView } from "./service.js";

/** Ce sur quoi porte un plan ; `type` nomme l'application qui en répond. */
export interface SeatingSubjectRef {
  readonly type: string;
  readonly id: string;
}

export type SeatingTableShape = "round" | "rectangle";

/**
 * Où sont les chaises : `around`, tout autour ; `facing`, sur les deux grands
 * côtés seulement, les bouts vides. Une table ronde est toujours `around`.
 */
export type SeatingArrangement = "around" | "facing";

/** Une table dans la salle. Longueurs en centimètres ; `xCm`, `yCm` : son CENTRE. */
export interface SeatingTableLayout {
  /** Unique dans la salle ; tout entier à partir de 1, celui de la caisse par exemple. */
  readonly number: number;
  readonly shape: SeatingTableShape;
  readonly xCm: number;
  readonly yCm: number;
  /** Le diamètre d'une table ronde, sa largeur sinon. */
  readonly widthCm: number;
  /** Égale à `widthCm` pour une table ronde. */
  readonly lengthCm: number;
  /** De 0 à 359. */
  readonly rotationDeg: number;
  /** De 1 à 60. */
  readonly seats: number;
  readonly arrangement: SeatingArrangement;
  /**
   * Une grande table découpée pour plusieurs groupes : les numéros de place de
   * chaque partie, dans l'ordre. Vide : d'un seul tenant ; sinon toutes ses places y
   * sont, chacune une fois.
   */
  readonly sections: readonly (readonly number[])[];
  /**
   * Les places désactivées, dans l'ordre : personne ne s'y assoit, et elles ne
   * comptent dans aucun total. Les autres gardent leur numéro.
   */
  readonly closedSeats: readonly number[];
  /** Le modèle de la bibliothèque dont elle est la copie, pour compter le stock ; sinon `null`. */
  readonly modelId: string | null;
}

/** Un mur de l'espace, vu de dessus. */
export type SeatingWall = "top" | "right" | "bottom" | "left";

/** **Une porte**, toujours dans un mur. Longueurs en centimètres. */
export interface SeatingDoor {
  /** Vide : l'écran dit « Porte » et son rang. */
  readonly name: string;
  /** Un mur de l'espace, ou le numéro d'une cloison. */
  readonly wall: SeatingWall | number;
  /** Le milieu de la porte, depuis le début du mur : à gauche, en haut, ou celui de la cloison. */
  readonly atCm: number;
  readonly widthCm: number;
  /** Sur une cloison : elle s'ouvre de l'autre côté. Toujours faux dans un mur. */
  readonly flipped: boolean;
  /** Une sortie de secours : ce qui la gêne se signale en rouge. */
  readonly emergency: boolean;
}

/** **Une cloison** droite, d'un point à l'autre. Longueurs en centimètres. */
export interface SeatingPartition {
  /** Unique dans l'espace : une porte désigne sa cloison par lui. */
  readonly number: number;
  readonly startXCm: number;
  readonly startYCm: number;
  readonly endXCm: number;
  readonly endYCm: number;
}

/**
 * `bar` et `furniture` prennent le sol ; `zone` se garde libre : un passage, une piste de
 * danse ; `closed` est hors de la soirée : personne n'y va.
 */
export type SeatingBlockKind = "bar" | "furniture" | "zone" | "closed";

/** Le remplissage d'un bloc, pour s'y retrouver d'un coup d'œil. */
export type SeatingBlockTexture = "plain" | "dots" | "stripes" | "hatching" | "grid";

/** **Une branche au bout d'un bloc**, de la même profondeur que lui : une fait un L, deux un U. */
export interface SeatingBlockArm {
  /** Sa longueur, mesurée par l'extérieur depuis le coin. */
  readonly lengthCm: number;
  /** Entre le bloc et elle, de 45 à 170 : 90 fait un angle droit. */
  readonly angleDeg: number;
  /** L'arrondi du coin extérieur ; 0 : un coin vif. */
  readonly radiusCm: number;
}

/**
 * **Un point d'un contour libre**, et ses deux poignées de Bézier. Le point se mesure depuis
 * le centre du bloc, sans sa rotation ; une poignée, depuis son point. À zéro des deux
 * côtés d'un segment, il est droit.
 */
export interface SeatingOutlineNode {
  readonly xCm: number;
  readonly yCm: number;
  readonly inXCm: number;
  readonly inYCm: number;
  readonly outXCm: number;
  readonly outYCm: number;
}

/** **Un bar, un meuble ou une zone** : un rectangle, un L ou un U. Longueurs en centimètres. */
export interface SeatingBlock {
  /** Unique dans l'espace. */
  readonly number: number;
  readonly kind: SeatingBlockKind;
  /** Vide : l'écran dit sa nature et son numéro. */
  readonly name: string;
  /** Le CENTRE du rectangle, ou du corps d'un L et d'un U. */
  readonly xCm: number;
  readonly yCm: number;
  readonly widthCm: number;
  readonly lengthCm: number;
  /** De 0 à 359. */
  readonly rotationDeg: number;
  /** À son bout gauche, vu sans rotation ; `null` : rien. */
  readonly leftArm: SeatingBlockArm | null;
  readonly rightArm: SeatingBlockArm | null;
  readonly texture: SeatingBlockTexture;
  /**
   * Un contour libre, fermé, de trois points au moins ; largeur et profondeur sont alors
   * celles du rectangle qui l'entoure. Vide : un rectangle, un L ou un U.
   */
  readonly outline: readonly SeatingOutlineNode[];
}

/** Une table sans sa place dans la salle : ce qu'un modèle retient. */
export type SeatingTableFurniture = Pick<
  SeatingTableLayout,
  "shape" | "widthCm" | "lengthCm" | "seats" | "arrangement"
>;

/** **Un modèle de table** d'un lieu, à poser dans une salle ou un plan, qui en prend une copie. */
export interface SeatingTableModelView extends SeatingTableFurniture {
  readonly id: string;
  readonly place: SeatingSubjectRef;
  readonly name: string;
  /** Combien le lieu en possède ; `null` : on ne compte pas. */
  readonly stock: number | null;
  readonly archived: boolean;
  readonly version: number;
}

export interface AddSeatingTableModelPayload extends SeatingTableFurniture {
  readonly place: SeatingSubjectRef;
  readonly name: string;
  readonly stock: number | null;
}

export interface CorrectSeatingTableModelPayload extends Omit<
  AddSeatingTableModelPayload,
  "place"
> {
  readonly version: number;
}

export interface SeatingRoomView {
  readonly id: string;
  readonly place: SeatingSubjectRef;
  readonly name: string;
  /** Combien de personnes y tiennent en même temps ; `null` : pas encore dit. */
  readonly maxAttendance: number | null;
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly doors: readonly SeatingDoor[];
  readonly partitions: readonly SeatingPartition[];
  readonly blocks: readonly SeatingBlock[];
  /** Ses mises en place en service, par nom. */
  readonly setups: readonly SeatingRoomSetupView[];
  readonly archived: boolean;
  readonly version: number;
}

/** Une mise en place, telle que son espace la montre. */
export interface SeatingRoomSetupView {
  readonly id: string;
  readonly name: string;
  readonly tables: readonly SeatingTableLayout[];
}

/** **Une mise en place** : des tables posées dans un espace, à copier dans une soirée. */
export interface SeatingSetupView extends SeatingRoomSetupView {
  readonly roomId: string;
  readonly archived: boolean;
  readonly version: number;
}

/** Une catégorie de billets de l'application ; le plan dit lesquelles s'assoient. */
export interface SeatingCategoryView {
  readonly id: string;
  readonly name: string;
}

export interface SeatingSeatView {
  /** De 1 au nombre de places ; autour d'une table, la dernière touche la première. */
  readonly number: number;
  /** `null` : libre. */
  readonly guestRef: string | null;
}

export interface SeatingPlanTableView extends SeatingTableLayout {
  readonly id: string;
  readonly seatList: readonly SeatingSeatView[];
}

export interface SeatingGuestView {
  readonly ref: string;
  /** `null` : l'écran dit « invité de » suivi du nom de la réservation. */
  readonly name: string | null;
  readonly categoryId: string;
  readonly seat: { readonly tableId: string; readonly seatNumber: number } | null;
}

/** Une réservation et ses convives « à table ». */
export interface SeatingBookingView {
  readonly ref: string;
  readonly name: string;
  /** `null` : elle n'est réunie à personne. */
  readonly partyId: string | null;
  readonly guests: readonly SeatingGuestView[];
}

/** Des réservations à placer ensemble. */
export interface SeatingPartyView {
  readonly id: string;
  /** Verrouillée, elle se déplace entière ou pas du tout. */
  readonly locked: boolean;
  readonly bookingRefs: readonly string[];
  /** Tous placés, mais pas côte à côte : un avertissement, jamais un refus. */
  readonly scattered: boolean;
}

/**
 * **Un espace posé dans un plan**, copié du lieu avec son décor. `xCm`, `yCm` : son coin en
 * haut à gauche, dans le repère du plan, au besoin négatifs. Portes, cloisons et blocs sont
 * dans SON repère. Une table lui appartient quand son centre est dedans.
 */
export interface SeatingPlanSpaceView {
  readonly number: number;
  /** Vide : l'écran dit « Espace » et son numéro. */
  readonly name: string;
  readonly roomId: string | null;
  /** La mise en place copiée ; `null` : aucune, ou un plan ouvert avant qu'on le garde. */
  readonly setupId: string | null;
  readonly xCm: number;
  readonly yCm: number;
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly doors: readonly SeatingDoor[];
  readonly partitions: readonly SeatingPartition[];
  readonly blocks: readonly SeatingBlock[];
}

export interface SeatingPlanView {
  readonly subject: SeatingSubjectRef;
  readonly label: string;
  /** Le lieu dont les salles s'appliquent ; `null` : aucun. */
  readonly place: SeatingSubjectRef | null;
  /** Un au moins ; ils se touchent au plus. Les tables du plan sont dans le même repère qu'eux. */
  readonly spaces: readonly SeatingPlanSpaceView[];
  readonly categories: readonly SeatingCategoryView[];
  readonly seatedCategoryIds: readonly string[];
  readonly servesMeal: boolean;
  /** Combien d'heures avant le début le client ne change plus rien seul. */
  readonly guestDeadlineHours: number;
  readonly tables: readonly SeatingPlanTableView[];
  readonly bookings: readonly SeatingBookingView[];
  readonly parties: readonly SeatingPartyView[];
  /** Les demandes de réunion qui attendent l'équipe, la plus ancienne d'abord. */
  readonly requests: readonly SeatingPartyRequestView[];
  /** Les fêtes, sans la fiche de service : aucune allergie n'y passe. */
  readonly celebrations: readonly SeatingCelebrationView[];
  readonly capacity: number;
  readonly guestCount: number;
  readonly seatedCount: number;
  readonly version: number;
}

/**
 * Un client a entré le code d'une autre réservation, et l'une des deux tablées
 * est déjà placée ou verrouillée : personne ne bouge avant l'équipe.
 */
export interface SeatingPartyRequestView {
  readonly id: string;
  readonly bookingRef: string;
  readonly bookingName: string;
  readonly guestCount: number;
  readonly targetBookingRef: string;
  readonly targetBookingName: string;
  /** Les tables de la tablée visée ; vide : pas encore placée. */
  readonly targetTableNumbers: readonly number[];
  /** ISO. */
  readonly requestedAt: string;
}

/** Accepter réunit les deux tablées sans déplacer personne. */
export interface DecideSeatingPartyRequestPayload {
  readonly accepted: boolean;
}

/** Ce qu'un plan d'un autre sujet peut donner à celui-ci. */
export interface SeatingPlanSourceView {
  readonly subject: SeatingSubjectRef;
  readonly label: string;
  /** Un report : ses convives ont ici leur remplaçant, tout se reprend. */
  readonly carriesGuests: boolean;
  readonly tableCount: number;
}

/**
 * Ouvre le plan en reprenant celui d'un autre sujet : ses tables et ses réglages ;
 * d'un sujet reporté, aussi ses tablées, codes, places, fêtes et allergies.
 */
export interface CarrySeatingPlanPayload {
  readonly source: SeatingSubjectRef;
}

/** Ce que l'écran lit avant de dessiner : le sujet existe, et a un plan ou non. */
export interface SeatingPlanLookupView {
  readonly label: string;
  readonly place: SeatingSubjectRef | null;
  readonly categories: readonly SeatingCategoryView[];
  readonly plan: SeatingPlanView | null;
  /** Les plans à reprendre ; vide dès que celui-ci est ouvert. */
  readonly sources: readonly SeatingPlanSourceView[];
}

export interface DrawSeatingRoomPayload {
  readonly place: SeatingSubjectRef;
  readonly name: string;
  /** Combien de personnes y tiennent en même temps ; `null` : pas encore dit. */
  readonly maxAttendance: number | null;
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly doors: readonly SeatingDoor[];
  readonly partitions: readonly SeatingPartition[];
  readonly blocks: readonly SeatingBlock[];
}

export interface CorrectSeatingRoomPayload extends Omit<DrawSeatingRoomPayload, "place"> {
  readonly version: number;
}

export interface DrawSeatingSetupPayload {
  readonly name: string;
  readonly tables: readonly SeatingTableLayout[];
}

export interface CorrectSeatingSetupPayload extends DrawSeatingSetupPayload {
  readonly version: number;
}

/** Archiver ou restaurer une salle, une mise en place, ou un modèle de table : la version que l'écran a vue. */
export interface ArchiveSeatingRoomPayload {
  readonly version: number;
}

/** Ouvre le plan d'un sujet : la copie d'une salle, ou une salle vide. */
export interface OpenSeatingPlanPayload {
  readonly roomId: string | null;
  /** La mise en place de cet espace ; `null` : sans table. */
  readonly setupId: string | null;
  /** Lues seulement sans salle. */
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly seatedCategoryIds: readonly string[];
}

/** Pose un autre espace du lieu dans le plan, avec ses tables ; son coin en haut à gauche. */
export interface AddSeatingSpacePayload {
  readonly roomId: string;
  /** La mise en place de cet espace ; `null` : sans table. */
  readonly setupId: string | null;
  readonly xCm: number;
  readonly yCm: number;
}

/** Remplace les tables d'un espace du plan, si personne n'y est assis ; `null` : sans table. */
export interface LayOutSeatingSpacePayload {
  readonly setupId: string | null;
}

/** Déplace un espace, ses tables et leurs convives. */
export interface MoveSeatingSpacePayload {
  readonly xCm: number;
  readonly yCm: number;
}

export interface SeatingPlanSettingsPayload {
  readonly seatedCategoryIds: readonly string[];
  readonly servesMeal: boolean;
  readonly guestDeadlineHours: number;
}

/**
 * Place des réservations, chacune avec la tablée verrouillée qui la contient.
 * Tous leurs convives s'assoient sur ces tables, remplies dans l'ordre, ou rien
 * ne bouge.
 */
export interface PlaceSeatingBookingsPayload {
  /** La partie visée, à partir de 1, d'une seule table découpée ; `null` : au mieux. */
  readonly sectionNumber: number | null;
  readonly bookingRefs: readonly string[];
  readonly tableIds: readonly string[];
}

/** Déplace UN convive ; `seatNumber` nul : la première place libre. */
export interface MoveSeatingGuestPayload {
  readonly guestRef: string;
  readonly tableId: string;
  readonly seatNumber: number | null;
}

/** Rend les places de ces réservations. */
export interface ReleaseSeatingBookingsPayload {
  readonly bookingRefs: readonly string[];
}

/** Réunit des réservations ; les tablées qu'elles avaient fusionnent. */
export interface FormSeatingPartyPayload {
  readonly bookingRefs: readonly string[];
}

export interface LockSeatingPartyPayload {
  readonly locked: boolean;
}

export interface DetachSeatingBookingPayload {
  readonly bookingRef: string;
}
