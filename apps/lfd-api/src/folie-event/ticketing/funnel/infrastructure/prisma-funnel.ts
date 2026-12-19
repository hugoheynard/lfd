import { Injectable } from "@nestjs/common";

import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { FUNNEL_STEPS, type FunnelPassage, type FunnelStep } from "../domain/funnel-step.js";
import { FunnelReader, type FunnelCount } from "../domain/ports/funnel.reader.js";
import { FunnelTally } from "../domain/ports/funnel-tally.js";

/**
 * Un `INSERT … ON CONFLICT DO UPDATE` par passage : la clé naît à un, ou monte
 * d'un, sans lecture préalable — deux gestes simultanés comptent tous deux.
 */
@Injectable()
export class PrismaFunnelTally extends FunnelTally {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async count(passages: readonly FunnelPassage[]): Promise<void> {
    for (const { legalEntityId, eventId, sessionId, step, day } of passages) {
      await this.prisma.$executeRaw`
        INSERT INTO "folie_event"."funnel_step"
          ("legal_entity_id", "event_id", "session_id", "step", "day", "count")
        VALUES (${legalEntityId}, ${eventId}, ${sessionId}, ${step}, ${day}::date, 1)
        ON CONFLICT ("event_id", "session_id", "step", "day")
        DO UPDATE SET "count" = "folie_event"."funnel_step"."count" + 1`;
    }
  }
}

const DAY_LENGTH = 10;

@Injectable()
export class PrismaFunnelReader extends FunnelReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofEvent(eventId: string, legalEntityId: string): Promise<readonly FunnelCount[]> {
    const rows = await this.prisma.folieEventFunnelStep.findMany({
      where: { eventId, legalEntityId },
      orderBy: [{ day: "asc" }, { sessionId: "asc" }],
      select: { sessionId: true, step: true, day: true, count: true },
    });
    return rows.map(({ sessionId, step, day, count }) => ({
      sessionId,
      step: stepOf(step),
      // Une colonne `DATE` revient à minuit UTC : sa partie date EST le jour écrit.
      day: day.toISOString().slice(0, DAY_LENGTH),
      count,
    }));
  }
}

function stepOf(step: string): FunnelStep {
  const known = FUNNEL_STEPS.find((candidate) => candidate === step);
  if (known === undefined) {
    throw new CorruptedRecordError("folie_event.funnel_step.step");
  }
  return known;
}
