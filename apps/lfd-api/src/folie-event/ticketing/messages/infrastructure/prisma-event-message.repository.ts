import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { EventMessage } from "../domain/event-message.js";
import { EventMessageRepository } from "../domain/ports/event-message.repository.js";
import { messageColumns, messageSnapshotOf } from "./event-message.mapper.js";

@Injectable()
export class PrismaEventMessageRepository extends EventMessageRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(message: EventMessage): Promise<void> {
    await this.prisma.folieEventEventMessage.create({ data: messageColumns(message.snapshot()) });
  }

  async nextToDeliver(): Promise<EventMessage | null> {
    const [held] = await this.prisma.$queryRaw<readonly { readonly id: string }[]>`
      SELECT "id" FROM "folie_event"."event_message"
       WHERE "finished_at" IS NULL
       ORDER BY "sent_at", "id"
       LIMIT 1
         FOR UPDATE SKIP LOCKED`;
    if (held === undefined) {
      return null;
    }
    const row = await this.prisma.folieEventEventMessage.findUniqueOrThrow({
      where: { id: held.id },
    });
    return EventMessage.rehydrate(messageSnapshotOf(row));
  }

  async saveFinish(message: EventMessage): Promise<void> {
    const { id, finishedAt } = message.snapshot();
    await this.prisma.folieEventEventMessage.update({ where: { id }, data: { finishedAt } });
  }

  async follow(legalEntityId: string, fromSessionId: string, toSessionId: string): Promise<void> {
    await this.prisma.folieEventEventMessage.updateMany({
      where: { legalEntityId, sessionId: fromSessionId, finishedAt: null },
      data: { sessionId: toSessionId },
    });
  }
}
