/**
 * **Le plan de table** (`documentation/folie-event/plan-de-table.md`, § 9 et
 * § 10) : ce que l'équipe lit et envoie sur `/seating`. Aucun mot de
 * billetterie : le plan porte sur un SUJET opaque (une séance pour Folie
 * Event), et la salle sur un LIEU opaque.
 */

/** Ce sur quoi porte un plan ; `type` nomme l'application qui en répond. */
export interface SeatingSubjectRef {
  readonly type: string;
  readonly id: string;
}

export type SeatingTableShape = "round" | "rectangle";

/** Une table dans la salle. Longueurs en centimètres ; `xCm`, `yCm` : son CENTRE. */
export interface SeatingTableLayout {
  /** Unique dans la salle, de 1 à 999. */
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
}

export interface SeatingRoomView {
  readonly id: string;
  readonly place: SeatingSubjectRef;
  readonly name: string;
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly tables: readonly SeatingTableLayout[];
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

export interface SeatingPlanView {
  readonly subject: SeatingSubjectRef;
  readonly label: string;
  /** Le lieu dont les salles s'appliquent ; `null` : aucun. */
  readonly place: SeatingSubjectRef | null;
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly categories: readonly SeatingCategoryView[];
  readonly seatedCategoryIds: readonly string[];
  readonly servesMeal: boolean;
  /** Combien d'heures avant le début le client ne change plus rien seul. */
  readonly guestDeadlineHours: number;
  readonly tables: readonly SeatingPlanTableView[];
  readonly bookings: readonly SeatingBookingView[];
  readonly parties: readonly SeatingPartyView[];
  readonly capacity: number;
  readonly guestCount: number;
  readonly seatedCount: number;
  readonly version: number;
}

/** Ce que l'écran lit avant de dessiner : le sujet existe, et a un plan ou non. */
export interface SeatingPlanLookupView {
  readonly label: string;
  readonly place: SeatingSubjectRef | null;
  readonly categories: readonly SeatingCategoryView[];
  readonly plan: SeatingPlanView | null;
}

export interface DrawSeatingRoomPayload {
  readonly place: SeatingSubjectRef;
  readonly name: string;
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly tables: readonly SeatingTableLayout[];
}

export interface CorrectSeatingRoomPayload extends Omit<DrawSeatingRoomPayload, "place"> {
  readonly version: number;
}

/** Archiver ou restaurer une salle : la version que l'écran a vue. */
export interface ArchiveSeatingRoomPayload {
  readonly version: number;
}

/** Ouvre le plan d'un sujet : la copie d'une salle, ou une salle vide. */
export interface OpenSeatingPlanPayload {
  readonly roomId: string | null;
  /** Lues seulement sans salle. */
  readonly widthCm: number;
  readonly lengthCm: number;
  readonly seatedCategoryIds: readonly string[];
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
