import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TransferRules, type EventTransferRules } from "../../channels/transfer-rules.js";

@Injectable()
export class PrismaTransferRules extends TransferRules {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  of(eventId: string): Promise<EventTransferRules | null> {
    return this.prisma.folieEventEvent.findUnique({
      where: { id: eventId },
      select: { transferAllowed: true, transferInvitations: true },
    });
  }
}
