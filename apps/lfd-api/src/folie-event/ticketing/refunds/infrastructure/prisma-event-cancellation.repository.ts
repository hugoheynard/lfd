import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { EventCancellation } from "../domain/event-cancellation.js";
import { EventCancellationRepository } from "../domain/ports/event-cancellation.repository.js";

@Injectable()
export class PrismaEventCancellationRepository extends EventCancellationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(cancellation: EventCancellation): Promise<void> {
    const { announced, ...row } = cancellation.snapshot();
    await this.prisma.folieEventCancellation.create({
      data: {
        ...row,
        announcedPurchases: announced.purchases,
        announcedCents: announced.amountCents,
      },
    });
  }
}
