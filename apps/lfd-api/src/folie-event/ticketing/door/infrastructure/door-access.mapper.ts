import type { FolieEventDoorAccess } from "../../../../platform/database/client/client.js";
import { DoorAccess } from "../domain/door-access.js";

export function toDoorAccess(row: FolieEventDoorAccess): DoorAccess {
  return DoorAccess.restore({
    id: row.id,
    legalEntityId: row.legalEntityId,
    eventId: row.eventId,
    sessionId: row.sessionId,
    label: row.label,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    openingHash: row.openingHash,
    openingExpiresAt: row.openingExpiresAt,
    openedAt: row.openedAt,
    secretHash: row.secretHash,
    scanUntil: row.scanUntil,
    depositUntil: row.depositUntil,
    revokedAt: row.revokedAt,
    revokedBy: row.revokedBy,
  });
}
