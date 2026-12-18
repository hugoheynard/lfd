import type { PresenceDelta } from "./door-passage.js";

/** Le compteur d'une séance, tel que la porte et l'équipe le lisent (`plan-e3.md`, § 6.5). */
export interface DoorPresence extends PresenceDelta {
  /** Entrées avec et sans billet, moins les sorties ; jamais sous zéro. */
  readonly present: number;
  /**
   * Le compte brut est négatif : des sorties sont arrivées avant les entrées
   * d'une autre porte. Affiché à zéro, et signalé.
   */
  readonly negative: boolean;
  /** Plus de présents que le maximum du lieu : signalé, jamais refusé. */
  readonly overMaximum: boolean;
}

/** Le compteur lu, jugé contre le maximum du lieu ; `null` : sans lieu, rien à dépasser. */
export function doorPresenceOf(counts: PresenceDelta, maxAttendance: number | null): DoorPresence {
  const raw = counts.ticketEntries + counts.walkIns - counts.exits;
  const present = Math.max(raw, 0);
  return {
    ...counts,
    present,
    negative: raw < 0,
    overMaximum: maxAttendance !== null && present > maxAttendance,
  };
}

/** Une séance où rien n'est encore passé. */
export const NO_PRESENCE: PresenceDelta = { ticketEntries: 0, walkIns: 0, exits: 0 };
