import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { EventNumbers } from "../domain/ports/event-numbers.js";

/**
 * Une seule écriture : la ligne de l'année reste verrouillée jusqu'à la fin de
 * la transaction, donc deux créations simultanées ne peuvent pas lire le même rang.
 */
@Injectable()
export class PrismaEventNumbers extends EventNumbers {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async reserve(year: number, count: number): Promise<number> {
    const { lastRank } = await this.prisma.folieEventEventNumberCounter.upsert({
      where: { year },
      create: { year, lastRank: count },
      update: { lastRank: { increment: count } },
    });
    return lastRank - count + 1;
  }
}
