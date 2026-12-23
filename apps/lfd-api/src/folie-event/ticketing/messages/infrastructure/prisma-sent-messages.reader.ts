import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SentMessagesReader, type SentMessage } from "../domain/ports/sent-messages.reader.js";
import { messageSnapshotOf } from "./event-message.mapper.js";

@Injectable()
export class PrismaSentMessagesReader extends SentMessagesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(eventId: string, legalEntityId: string): Promise<readonly SentMessage[]> {
    const rows = await this.prisma.folieEventEventMessage.findMany({
      where: { eventId, legalEntityId },
      include: { _count: { select: { recipients: true } } },
      orderBy: [{ sentAt: "desc" }, { id: "desc" }],
    });
    return rows.map(({ _count, ...row }) => ({
      ...messageSnapshotOf(row),
      requested: _count.recipients,
    }));
  }
}
