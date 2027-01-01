/**
 * Ce que partagent les écrans de Folie Event, la billetterie
 * (`documentation/folie-event/plan-e1.md`, § 8), et ses fiches de base : qui
 * gère quelle société, les lieux, les thèmes.
 *
 * Un geste porte la `version` que l'écran montrait ; dépassée, l'API refuse.
 */

/** Un texte public. Le français fait foi. */
export interface FolieEventText {
  readonly fr: string;
  readonly en?: string | undefined;
}

export interface FolieEventTextInput {
  readonly fr?: string | undefined;
  readonly en?: string | undefined;
}

/** Un jour et une heure de Paris. */
export interface FolieEventMoment {
  readonly day: string;
  readonly time: string;
}

export interface FolieEventCreatedView {
  readonly id: string;
}

export interface FolieEventTransitionPayload {
  readonly version: number;
}

/** En service, ou archivé. Rien ne se supprime. */
export type FolieEventRecordStatus = "active" | "archived";

/** Une société qui peut tenir des événements. Archivée : se consulte, ne se choisit plus. */
export interface FolieEventCompanyView {
  readonly id: string;
  readonly name: string;
  readonly archived: boolean;
}

/** Une personne de l'équipe, et les sociétés qu'elle gère. */
export interface FolieEventCompanyManagerView {
  readonly staffUserId: string;
  /** `null` : la fiche a disparu de l'annuaire, ou ne porte pas de nom. */
  readonly name: string | null;
  /**
   * Tient-elle le droit « Programme » ? Sans lui, ses sociétés ne lui ouvrent
   * rien : l'écran le dit plutôt que de laisser croire à un accès.
   */
  readonly holdsProgramme: boolean;
  readonly companyIds: readonly string[];
}

/** `GET /folie-event/admin/company-access`. */
export interface FolieEventCompanyAccessView {
  readonly companies: readonly FolieEventCompanyView[];
  readonly managers: readonly FolieEventCompanyManagerView[];
}

export interface FolieEventVenueAddress {
  readonly line1: string;
  /** Vide s'il n'y en a pas. */
  readonly line2: string;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
}

export interface FolieEventVenueDetails {
  readonly name: string;
  readonly address: FolieEventVenueAddress;
  /** Combien de personnes peuvent s'y trouver en même temps. */
  readonly maxAttendance: number;
}

export interface FolieEventVenueView extends FolieEventVenueDetails {
  /** La somme des jauges de ses espaces si tous en ont une ; sinon le nombre saisi. */
  readonly maxAttendance: number;
  /** Le nombre saisi sur la fiche. */
  readonly enteredMaxAttendance: number;
  /** Ses espaces en service. */
  readonly spaceCount: number;
  readonly spacesWithoutLimit: number;
  readonly id: string;
  readonly legalEntityId: string;
  readonly status: FolieEventRecordStatus;
  readonly version: number;
}

export interface DeclareFolieEventVenuePayload extends FolieEventVenueDetails {
  readonly legalEntityId: string;
}

export interface CorrectFolieEventVenuePayload extends FolieEventVenueDetails {
  readonly version: number;
}

export interface FolieEventThemeView {
  readonly id: string;
  readonly legalEntityId: string;
  readonly name: string;
  /** L'adresse d'une image de la médiathèque ; `null` : pas d'affiche. */
  readonly posterUrl: string | null;
  /** `#rrggbb` ; une soirée la suit en direct, tant qu'elle n'a pas la sienne. */
  readonly posterColor: string | null;
  readonly text: FolieEventText | null;
  readonly status: FolieEventRecordStatus;
  readonly version: number;
}

export interface FolieEventThemeDetails {
  readonly name: string;
  readonly posterUrl: string | null;
  /** Absente : celle en place ; `null` l'efface. */
  readonly posterColor?: string | null | undefined;
  readonly text: FolieEventTextInput | null;
}

export interface DeclareFolieEventThemePayload extends FolieEventThemeDetails {
  readonly legalEntityId: string;
}

export interface CorrectFolieEventThemePayload extends FolieEventThemeDetails {
  readonly version: number;
}

/** Vers une autre société que la personne gère. */
export interface DuplicateFolieEventThemePayload {
  readonly legalEntityId: string;
}

/** Un lieu ou un thème cité, lu en direct. */
export interface FolieEventNamedChoice {
  readonly id: string;
  readonly name: string;
  readonly archived: boolean;
}
