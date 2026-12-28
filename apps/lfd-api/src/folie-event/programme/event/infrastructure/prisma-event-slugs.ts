import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { EventSlugs } from "../domain/ports/event-slugs.js";

@Injectable()
export class PrismaEventSlugs extends EventSlugs {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async takenAmong(slugs: readonly string[]): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.folieEventEventSlug.findMany({
      where: { slug: { in: [...slugs] } },
      select: { slug: true },
    });
    return new Set(rows.map(({ slug }) => slug));
  }
}
