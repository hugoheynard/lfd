import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ResaleRules } from "../../channels/resale-rules.js";
import type { ResaleSettings } from "../domain/value-objects/resale-settings.js";
import { readResale } from "./resale-columns.js";

@Injectable()
export class PrismaResaleRules extends ResaleRules {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(eventId: string): Promise<ResaleSettings | null> {
    const row = await this.prisma.folieEventEvent.findUnique({
      where: { id: eventId },
      select: {
        resalePrice: true,
        resaleOpens: true,
        resaleClosesMinutes: true,
        resaleFeeCents: true,
      },
    });
    return row === null ? null : readResale(row);
  }
}
