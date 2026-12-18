import { Injectable } from "@nestjs/common";

import type { FolieEventDoorPassage as PassageRow } from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  FLAGGED_OUTCOMES,
  type DoorPageRequest,
  type FlaggedPassage,
  type FlaggedPassagePage,
} from "../domain/door-flags.js";
import type { DoorScope } from "../domain/door-roster.js";
import { DoorFlaggedPassagesReader } from "../domain/ports/door-flagged-passages.reader.js";
import { doorPassageOf } from "./door-passage.mapper.js";

type Labels = ReadonlyMap<string, string>;
type Tickets = ReadonlyMap<string, NonNullable<FlaggedPassage["ticket"]>>;

/**
 * Les passages signalés d'une séance, une page et leur compte ; puis le nom
 * des portes et les billets de cette page, **lus dans la société** : un
 * billet d'ailleurs n'y est pas trouvé, et sort sans billet.
 */
@Injectable()
export class PrismaDoorFlaggedPassagesReader extends DoorFlaggedPassagesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async pageOf(scope: DoorScope, { offset, limit }: DoorPageRequest): Promise<FlaggedPassagePage> {
    const { legalEntityId, sessionId } = scope;
    const where = {
      sessionId,
      legalEntityId,
      OR: [{ outcome: { in: [...FLAGGED_OUTCOMES] } }, { afterService: true }],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.folieEventDoorPassage.findMany({
        where,
        orderBy: [{ receivedAt: "desc" }, { accessId: "asc" }, { clientId: "asc" }],
        skip: offset,
        take: limit,
      }),
      this.prisma.folieEventDoorPassage.count({ where }),
    ]);
    const [labels, tickets] = await Promise.all([
      this.labelsOf(scope, rows),
      this.ticketsOf(scope, rows),
    ]);
    return { items: rows.map((row) => flaggedOf(row, labels, tickets)), total };
  }

  private async labelsOf({ legalEntityId, sessionId }: DoorScope, rows: readonly PassageRow[]) {
    const accesses = await this.prisma.folieEventDoorAccess.findMany({
      where: { legalEntityId, sessionId, id: { in: unique(rows.map((row) => row.accessId)) } },
      select: { id: true, label: true },
    });
    return new Map(accesses.map(({ id, label }) => [id, label]));
  }

  private async ticketsOf({ legalEntityId }: DoorScope, rows: readonly PassageRow[]) {
    const ids = unique(rows.flatMap((row) => (row.ticketId === null ? [] : [row.ticketId])));
    const tickets = await this.prisma.folieEventTicket.findMany({
      where: { legalEntityId, id: { in: ids } },
      select: { id: true, code: true, holderName: true },
    });
    return new Map(tickets.map((ticket) => [ticket.id, ticket]));
  }
}

function flaggedOf(row: PassageRow, labels: Labels, tickets: Tickets): FlaggedPassage {
  const { accessId, kind, outcome, afterService, deviceAt, receivedAt, ticketId } =
    doorPassageOf(row);
  return {
    accessId,
    accessLabel: labelOf(labels, accessId),
    kind,
    outcome,
    afterService,
    deviceAt,
    receivedAt,
    ticket: ticketId === null ? null : (tickets.get(ticketId) ?? null),
  };
}

/** Un passage vient d'un accès de la séance, qui ne se supprime pas : sans lui, la ligne est corrompue. */
function labelOf(labels: Labels, accessId: string): string {
  const label = labels.get(accessId);
  if (label === undefined) {
    throw new CorruptedRecordError("folie_event.door_passage.access_id");
  }
  return label;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}
