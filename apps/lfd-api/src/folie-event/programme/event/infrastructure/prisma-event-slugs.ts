import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { EventSlugs } from "../domain/ports/event-slugs.js";

@Injectable()
export class PrismaEventSlugs extends EventSlugs {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async isTaken(slug: string): Promise<boolean> {
    return (await this.prisma.folieEventEventSlug.count({ where: { slug } })) > 0;
  }
}
