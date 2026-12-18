import type { DoorPassageKind, DoorPassageOutcome } from "./door-passage.js";

/**
 * Les classements que l'équipe doit voir (`plan-e3.md`, § 2) : un double, un
 * billet annulé, d'ailleurs ou inconnu. Un passage fait hors du service selon
 * le téléphone se signale aussi, quel que soit son classement.
 */
export const FLAGGED_OUTCOMES: readonly DoorPassageOutcome[] = [
  "duplicate",
  "cancelled",
  "foreign",
  "unknown",
];

/** Une page demandée : où elle commence, combien elle en porte. */
export interface DoorPageRequest {
  readonly offset: number;
  readonly limit: number;
}

/**
 * Un passage signalé, tel que l'équipe le lit : la porte qui l'a envoyé par
 * son nom, les deux heures, et le billet seulement s'il est de la société.
 */
export interface FlaggedPassage {
  readonly accessId: string;
  readonly accessLabel: string;
  readonly kind: DoorPassageKind;
  readonly outcome: DoorPassageOutcome;
  readonly afterService: boolean;
  readonly deviceAt: Date;
  readonly receivedAt: Date;
  readonly ticket: {
    readonly id: string;
    readonly code: string;
    readonly holderName: string;
  } | null;
}

/** Une page de passages signalés, et leur compte toutes pages confondues. */
export interface FlaggedPassagePage {
  readonly items: readonly FlaggedPassage[];
  readonly total: number;
}

/** Les billets d'une séance pour la porte : entrés, et attendus (valides et entrés). */
export interface DoorTicketTally {
  readonly entered: number;
  readonly expected: number;
}
