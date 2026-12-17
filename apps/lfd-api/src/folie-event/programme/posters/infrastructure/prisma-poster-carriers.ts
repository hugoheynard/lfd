import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PosterCarriers, type PosterCarrier } from "../domain/poster-carriers.js";

/** Une requête par question, sur l'index `poster_url`. */
@Injectable()
export class PrismaPosterCarriers extends PosterCarriers {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>> {
    if (urls.length === 0) {
      return new Map();
    }
    const groups = await this.prisma.folieEventTheme.groupBy({
      by: ["posterUrl"],
      where: { posterUrl: { in: [...urls] } },
      _count: { _all: true },
    });
    return new Map(
      groups.flatMap((group) =>
        group.posterUrl === null ? [] : [[group.posterUrl, group._count._all] as const],
      ),
    );
  }

  async themesShowing(url: string): Promise<readonly PosterCarrier[]> {
    const rows = await this.prisma.folieEventTheme.findMany({
      where: { posterUrl: url },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, legalEntityId: true },
    });
    return rows.map(({ id, name, legalEntityId }) => ({ id, label: name, legalEntityId }));
  }
}
