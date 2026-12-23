import { Global, Injectable, Module } from "@nestjs/common";
import { z } from "zod";

import {
  EVENT_FACTS,
  EVENT_SUBJECT,
  TICKET_TYPE_FACTS,
} from "../../../folie-event/programme/event/domain/event-facts.js";
import {
  PriceHistoryFacts,
  type PriceChangeFact,
  type PriceHistorySearch,
} from "../../../folie-event/programme/event/domain/ports/price-history.js";
import { RECURRING_FACTS } from "../../../folie-event/programme/recurring/domain/recurring-facts.js";
import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";

const words = z.array(z.string());
const stepsSchema = z.object({ subjectLabel: z.string(), from: words, to: words });
const linesSchema = z.object({ added: words, changed: words, archived: words });
const recurringSchema = z.object({
  subjectLabel: z.string(),
  changes: z.object({
    ticketTypes: z.object({ from: z.string().nullable(), to: z.string().nullable() }),
  }),
});

const said = (value: string | null): readonly string[] => (value === null ? [] : [value]);

interface FactRow {
  readonly id: string;
  readonly type: string;
  readonly occurredAt: Date;
  readonly actorName: string | null;
  readonly payload: unknown;
}

/** Une charge qu'on ne sait plus lire se saute : l'historique montre le reste, le journal garde tout. */
function changeOf({
  id,
  type,
  occurredAt,
  actorName,
  payload,
}: FactRow): readonly PriceChangeFact[] {
  const who = { id, at: occurredAt, by: actorName };
  if (type === TICKET_TYPE_FACTS.priceChanged) {
    const { data } = stepsSchema.safeParse(payload);
    return data === undefined
      ? []
      : [{ ...who, source: "steps", subject: data.subjectLabel, from: data.from, to: data.to }];
  }
  if (type === EVENT_FACTS.ticketTypesChanged) {
    const { data } = linesSchema.safeParse(payload);
    return data === undefined
      ? []
      : [
          {
            ...who,
            source: "ticket_types",
            subject: "",
            from: data.archived,
            to: [...data.added, ...data.changed],
          },
        ];
  }
  const { data } = recurringSchema.safeParse(payload);
  return data === undefined
    ? []
    : [
        {
          ...who,
          source: "recurring",
          subject: data.subjectLabel,
          from: said(data.changes.ticketTypes.from),
          to: said(data.changes.ticketTypes.to),
        },
      ];
}

/**
 * La lecture des faits de prix, côté journal : `activity_events` est au schéma
 * `growth`, et seule la racine connaît les deux côtés.
 */
@Injectable()
class ActivityPriceHistoryFacts extends PriceHistoryFacts {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of({ eventId, recurringEventId, limit }: PriceHistorySearch) {
    const rows = await this.prisma.activityEvent.findMany({
      where: {
        OR: [
          {
            type: TICKET_TYPE_FACTS.priceChanged,
            payload: { path: ["eventId"], equals: eventId },
          },
          { type: EVENT_FACTS.ticketTypesChanged, subjectType: EVENT_SUBJECT, subjectId: eventId },
          ...(recurringEventId === null
            ? []
            : [
                {
                  type: RECURRING_FACTS.changed,
                  subjectId: recurringEventId,
                  payload: { path: ["changes", "ticketTypes"], not: Prisma.AnyNull },
                },
              ]),
        ],
      },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      take: limit,
      select: { id: true, type: true, occurredAt: true, actorName: true, payload: true },
    });
    return rows.flatMap(changeOf);
  }
}

/**
 * **L'historique des prix de Folie Event, relié au journal.** `@Global` : le
 * programme ne peut pas importer ce module sans dépendre de la racine.
 */
@Global()
@Module({
  providers: [{ provide: PriceHistoryFacts, useClass: ActivityPriceHistoryFacts }],
  exports: [PriceHistoryFacts],
})
export class FolieEventPriceHistoryModule {}
