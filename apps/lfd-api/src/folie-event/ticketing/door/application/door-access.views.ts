import type {
  FolieEventDoorAccessIssuedView,
  FolieEventDoorAccessView,
} from "@lfd/backoffice-contracts";
import type { FolieEventDoorOpenedView, FolieEventDoorPassView } from "@lfd/folie-event-contracts";

import type { DoorAccess } from "../domain/door-access.js";

/* Ce que l'équipe lit des accès vit dans les contrats du back-office ; ce que le téléphone reçoit, dans les siens. */
export type { FolieEventDoorAccessIssuedView, FolieEventDoorAccessView };

export type { FolieEventDoorOpenedView, FolieEventDoorPassView };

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
