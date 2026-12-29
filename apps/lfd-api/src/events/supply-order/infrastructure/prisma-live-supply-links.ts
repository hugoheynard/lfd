import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { type LiveSupplyLink, LiveSupplyLinks } from "../domain/ports/live-supply-links.js";

@Injectable()
export class PrismaLiveSupplyLinks extends LiveSupplyLinks {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  ofEvent(eventId: string): Promise<readonly LiveSupplyLink[]> {
    return this.prisma.eventSupplyOrder.findMany({
      where: { eventOrder: { eventId }, releasedAt: null },
      select: { eventOrderId: true, orderId: true },
      orderBy: { id: "asc" },
    });
  }
}
