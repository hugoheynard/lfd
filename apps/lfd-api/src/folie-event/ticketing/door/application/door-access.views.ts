import type { DoorAccess, DoorAccessState } from "../domain/door-access.js";

/*
 * Ces formes vivent dans l'API tant qu'aucun écran ne les lit
 * (`contracts-audiences`) : l'écran des accès (E3.4) les emportera dans les
 * contrats du back-office, l'application de scan (FE4) celles du téléphone.
 */

/**
 * L'accès créé, et son code d'ouverture — **montré une seule fois**, à
 * afficher en QR (`plan-e3.md`, § 7.1) : le serveur n'en garde que l'empreinte.
 */
export interface FolieEventDoorAccessIssuedView {
  readonly id: string;
  readonly openingCode: string;
  readonly openingExpiresAt: string;
}

/** Un accès de porte, sans code ni secret. Les instants sont en ISO. */
export interface FolieEventDoorAccessView {
  readonly id: string;
  readonly label: string;
  readonly state: DoorAccessState;
  readonly createdAt: string;
  readonly createdBy: string;
  readonly openingExpiresAt: string;
  readonly openedAt: string | null;
  /** Jusqu'où il scanne : la fin de la séance. */
  readonly scanUntil: string;
  /** Jusqu'où il dépose les passages déjà faits. */
  readonly depositUntil: string;
  readonly revokedAt: string | null;
}

/**
 * Ce que le téléphone reçoit en ouvrant son accès (`plan-e3.md`, § 7.2) : son
 * jeton, montré une seule fois, et la fenêtre où il sert. Vit dans l'API tant
 * qu'aucun écran ne le lit : l'application de scan (FE4) l'emportera.
 */
export interface FolieEventDoorOpenedView {
  /** `<accessId>.<secret>`, à poser dans l'en-tête `X-Folie-Event-Door`. */
  readonly token: string;
  readonly label: string;
  readonly scanUntil: string;
  readonly depositUntil: string;
}

/** Ce que le garde de la porte a reconnu, pour les routes de porte. */
export interface FolieEventDoorPassView {
  readonly label: string;
  readonly canScan: boolean;
  readonly canDeposit: boolean;
  readonly scanUntil: string;
  readonly depositUntil: string;
}

export function doorAccessView(access: DoorAccess, at: Date): FolieEventDoorAccessView {
  const s = access.snapshot();
  return {
    id: s.id,
    label: s.label,
    state: access.stateAt(at),
    createdAt: s.createdAt.toISOString(),
    createdBy: s.createdBy,
    openingExpiresAt: s.openingExpiresAt.toISOString(),
    openedAt: s.openedAt?.toISOString() ?? null,
    scanUntil: s.scanUntil.toISOString(),
    depositUntil: s.depositUntil.toISOString(),
    revokedAt: s.revokedAt?.toISOString() ?? null,
  };
}
