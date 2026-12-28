import type { PrismaService } from "../../../../platform/database/prisma.service.js";
import { passageRef } from "../domain/door-passage.js";
import type { DoorScope } from "../domain/door-roster.js";
import type { DoorEntryTimes, DoorTicketRow } from "./door-ticket.mapper.js";

/** Les billets déjà entrés parmi ces lignes. */
export function enteredIds(
  rows: readonly (Pick<DoorTicketRow, "firstEntryPassage"> & { readonly id: string })[],
): readonly string[] {
  return rows.filter(({ firstEntryPassage }) => firstEntryPassage !== null).map(({ id }) => id);
}

/**
 * L'heure, selon la porte, des premières entrées de la séance, ou de ces
 * billets seulement. Lue après la liste, hors de son instantané : un passage
 * enregistré ne change plus.
 */
export async function doorEntryTimes(
  prisma: PrismaService,
  { legalEntityId, sessionId }: DoorScope,
  ticketIds?: readonly string[],
): Promise<DoorEntryTimes> {
  if (ticketIds?.length === 0) {
    return new Map();
  }
  const rows = await prisma.folieEventDoorPassage.findMany({
    where: {
      sessionId,
      legalEntityId,
      outcome: "admitted",
      ...(ticketIds === undefined ? {} : { ticketId: { in: [...ticketIds] } }),
    },
    select: { accessId: true, clientId: true, deviceAt: true },
  });
  return new Map(
    rows.map(({ accessId, clientId, deviceAt }) => [passageRef(accessId, clientId), deviceAt]),
  );
}
