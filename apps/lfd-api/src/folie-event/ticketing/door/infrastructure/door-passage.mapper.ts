import type {
  Prisma,
  FolieEventDoorPassage as PassageRow,
} from "../../../../platform/database/client/client.js";
import { oneOf } from "../../tickets/infrastructure/ticket.mapper.js";
import type { DoorPassage, DoorPassageKind, DoorPassageOutcome } from "../domain/door-passage.js";
import type { DoorPassageChange } from "../domain/door-roster.js";

const KINDS: readonly DoorPassageKind[] = ["ticket_entry", "walk_in", "exit"];
const OUTCOMES: readonly DoorPassageOutcome[] = [
  "admitted",
  "duplicate",
  "cancelled",
  "foreign",
  "unknown",
  "walk_in",
  "exit",
];

/** Une ligne `folie_event.door_passage` relue ; un genre ou un classement inconnus sont une corruption. */
export function doorPassageOf(row: PassageRow): DoorPassage {
  return {
    accessId: row.accessId,
    clientId: row.clientId,
    legalEntityId: row.legalEntityId,
    sessionId: row.sessionId,
    kind: oneOf(KINDS, row.kind, "folie_event.door_passage.kind"),
    ticketId: row.ticketId,
    outcome: oneOf(OUTCOMES, row.outcome, "folie_event.door_passage.outcome"),
    deviceAt: row.deviceAt,
    receivedAt: row.receivedAt,
    afterService: row.afterService,
  };
}

/** Le passage, tel que les autres portes l'apprennent. */
export function doorPassageChangeOf(row: PassageRow): DoorPassageChange {
  const { accessId, clientId, kind, ticketId, outcome, deviceAt, afterService } =
    doorPassageOf(row);
  return { accessId, clientId, kind, ticketId, outcome, deviceAt, afterService };
}

/** Le passage → la ligne ; `rev` est posé au commit par le déclencheur. */
export function doorPassageRowOf(
  passage: DoorPassage,
): Prisma.FolieEventDoorPassageCreateManyInput {
  return { ...passage };
}
