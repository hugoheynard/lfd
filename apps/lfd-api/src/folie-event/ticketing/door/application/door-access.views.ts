import type {
  FolieEventDoorAccessIssuedView,
  FolieEventDoorAccessView,
} from "@lfd/backoffice-contracts";

import type { DoorAccess } from "../domain/door-access.js";

/*
 * Ce que l'équipe lit des accès vit dans les contrats du back-office, qui les
 * lit ; ce que le téléphone reçoit reste ici tant qu'aucun écran ne le lit
 * (`contracts-audiences`) : l'application de scan (FE4) l'emportera.
 */
export type { FolieEventDoorAccessIssuedView, FolieEventDoorAccessView };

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
