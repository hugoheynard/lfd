/**
 * **Les allergies, les célébrations et la fiche de service** du plan de table
 * (`documentation/folie-event/plan-de-table.md`, § 5 et § 11).
 *
 * 🔴 Une allergie est une donnée de santé : ces formes ne servent qu'à qui a
 * `seating_allergies`, et rien d'autre dans le back-office ne les relit.
 */

/** Une famille entière (« fruits à coque ») ou un seul allergène (« noisettes »). */
export type SeatingAllergyChoiceKind = "category" | "entry";

export interface SeatingAllergyChoiceRef {
  readonly kind: SeatingAllergyChoiceKind;
  /** La clé de la catégorie, ou le code de l'allergène. */
  readonly key: string;
}

export interface SeatingAllergyChoiceView extends SeatingAllergyChoiceRef {
  /** Le libellé FIGÉ à la réponse : il reste lisible si la liste change. */
  readonly label: string;
}

/**
 * Trois réponses, jamais confondues : `unanswered` ne s'affiche JAMAIS comme
 * « aucune allergie ».
 */
export type SeatingAllergyAnswer = "unanswered" | "none" | "declared";

export interface SeatingAllergiesView {
  readonly answer: SeatingAllergyAnswer;
  readonly choices: readonly SeatingAllergyChoiceView[];
  /** Vide : aucune précision. */
  readonly note: string;
  /** ISO ; `null` : sans réponse. */
  readonly answeredAt: string | null;
}

export type SeatingCelebrationKind = "birthday" | "wedding" | "other";

export interface SeatingCelebrationView {
  readonly bookingRef: string;
  readonly bookingName: string;
  readonly kind: SeatingCelebrationKind;
  readonly note: string;
  /** Qui est fêté ; `null` : non précisé, ou son billet n'est plus vivant. */
  readonly guestRef: string | null;
  readonly guestName: string | null;
  /** À ne dire à personne de la tablée. */
  readonly surprise: boolean;
}

export interface SeatingServiceGuestView {
  readonly ref: string;
  /** `null` : « invité de » suivi du nom de la réservation. */
  readonly name: string | null;
  readonly bookingRef: string;
  readonly bookingName: string;
  /** `null` : pas encore placé. */
  readonly seatNumber: number | null;
  /**
   * ABSENT quand la personne n'a pas `seating_allergies` : l'écran dit « accès
   * réservé », pour que personne ne croie qu'il n'y en a pas.
   */
  readonly allergies?: SeatingAllergiesView | undefined;
}

export interface SeatingServiceTableView {
  readonly tableId: string;
  readonly number: number;
  /** Où elle se trouve ; `null` quand la soirée tient dans un seul espace. */
  readonly spaceName: string | null;
  /** Dans l'ordre des places. */
  readonly guests: readonly SeatingServiceGuestView[];
  readonly celebrations: readonly SeatingCelebrationView[];
}

export interface SeatingAllergyTotalView {
  readonly label: string;
  readonly guestCount: number;
}

/** Table par table, ce que la salle et la cuisine doivent savoir. */
export interface SeatingServiceSheetView {
  readonly label: string;
  /** ISO : l'heure de lecture, imprimée sur la fiche. */
  readonly readAt: string;
  /** Change dès que quoi que ce soit de la fiche change : l'écran compare. */
  readonly fingerprint: string;
  readonly servesMeal: boolean;
  readonly allergiesVisible: boolean;
  readonly tables: readonly SeatingServiceTableView[];
  /** Les convives à table qui n'ont pas de place. */
  readonly unseated: readonly SeatingServiceGuestView[];
  readonly unseatedCelebrations: readonly SeatingCelebrationView[];
  /** Vides et nul sans `seating_allergies`. */
  readonly totals: readonly SeatingAllergyTotalView[];
  readonly unansweredCount: number | null;
}

/** La liste à cocher, du bloc `allergens` : jamais une ligne archivée. */
export interface SeatingAllergyOptionView {
  readonly key: string;
  readonly label: string;
  readonly entries: readonly { readonly code: string; readonly label: string }[];
}

export interface SeatingAllergyOptionsView {
  readonly categories: readonly SeatingAllergyOptionView[];
  /** Le texte d'accord à lire au convive, et sa version, renvoyée avec la réponse. */
  readonly consentText: string;
  readonly consentVersion: string;
}

export interface RecordSeatingAllergiesPayload {
  readonly answer: "none" | "declared";
  readonly choices: readonly SeatingAllergyChoiceRef[];
  readonly note: string;
  /** L'équipe confirme que le convive est d'accord ; jamais coché d'avance. */
  readonly consentGiven: true;
  readonly consentVersion: string;
}

export interface RecordSeatingCelebrationPayload {
  readonly kind: SeatingCelebrationKind;
  /** Obligatoire pour `other`. */
  readonly note: string;
  readonly guestRef: string | null;
  readonly surprise: boolean;
}
