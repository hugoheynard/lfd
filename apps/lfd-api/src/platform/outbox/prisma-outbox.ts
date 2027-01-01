import { Injectable } from "@nestjs/common";

import { currentRequestContext } from "../context/request-context.store.js";
import { PrismaService } from "../database/prisma.service.js";
import { currentTransaction } from "../database/transaction.store.js";
import { IdGenerator } from "../id/id-generator.js";
import { Clock } from "../time/clock.js";
import type { DurableFact } from "./durable-event.js";
import { DurableSubscribers } from "./durable-handler.js";
import { Outbox } from "./outbox.js";
import { DurableFactOutsideUnitOfWorkError } from "./outbox-errors.js";

/** Préfixe des identifiants de message — lisible dans un journal. */
const MESSAGE_ID_PREFIX = "outbox_";

/**
 * L'écriture de faits durables : les messages ET une livraison par abonné
 * inscrit, en UNE instruction quel que soit leur nombre, dans la transaction ambiante.
 *
 * `ON CONFLICT (key) DO NOTHING` : un fait déjà écrit ne se réécrit pas, et
 * ses livraisons non plus — la CTE ne rend aucune ligne.
 */
@Injectable()
export class PrismaOutbox extends Outbox {
  constructor(
    private readonly prisma: PrismaService,
    private readonly subscribers: DurableSubscribers,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {
    super();
  }

  append(fact: DurableFact): Promise<void> {
    return this.appendAll([fact]);
  }

  override async appendAll(facts: readonly DurableFact[]): Promise<void> {
    const [first] = facts;
    if (first === undefined) {
      return;
    }
    if (currentTransaction() === undefined) {
      throw new DurableFactOutsideUnitOfWorkError(first.type);
    }
    const now = this.clock.now();
    const traceId = currentRequestContext()?.traceId ?? null;
    const rows = facts.map(({ key, type, payload }) => ({
      id: `${MESSAGE_ID_PREFIX}${this.ids.next()}`,
      key,
      type,
      payload,
    }));
    const deliveries = [...new Set(facts.map(({ type }) => type))].flatMap((type) =>
      this.subscribers.subscribersOf(type).map(({ name }) => ({ type, name })),
    );
    await this.prisma.$executeRaw`
      WITH inserted AS (
        INSERT INTO platform.outbox (id, key, type, payload, occurred_at, trace_id)
        SELECT fact.id, fact.key, fact.type, fact.payload, ${now}::timestamptz, ${traceId}
        FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
          AS fact(id text, key text, type text, payload jsonb)
        ON CONFLICT (key) DO NOTHING
        RETURNING id, type
      )
      INSERT INTO platform.outbox_delivery (event_id, subscriber, next_attempt_at)
      SELECT inserted.id, subscriber.name, ${now}::timestamptz
      FROM inserted
      JOIN jsonb_to_recordset(${JSON.stringify(deliveries)}::jsonb)
        AS subscriber(type text, name text) ON subscriber.type = inserted.type
    `;
  }
}
