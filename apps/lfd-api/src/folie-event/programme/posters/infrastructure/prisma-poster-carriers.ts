import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";
import { PosterCarriers, type PosterCarrier } from "../domain/poster-carriers.js";

/** Une requête par table et par question, sur l'index `poster_url`. */
@Injectable()
export class PrismaPosterCarriers extends PosterCarriers {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>> {
    const total = new Map<string, number>();
    if (urls.length === 0) {
      return total;
    }
    const question = {
      by: ["posterUrl" as const],
      where: { posterUrl: { in: [...urls] } },
      _count: { _all: true as const },
    };
    const answers = await Promise.all([
      this.prisma.folieEventTheme.groupBy(question),
      this.prisma.folieEventEvent.groupBy(question),
    ]);
    for (const { posterUrl, _count } of answers.flat()) {
      if (posterUrl !== null) {
        total.set(posterUrl, (total.get(posterUrl) ?? 0) + _count._all);
      }
    }
    return total;
  }

  async showing(url: string): Promise<readonly PosterCarrier[]> {
    const [themes, events] = await Promise.all([
      this.prisma.folieEventTheme.findMany({
        where: { posterUrl: url },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: { id: true, name: true, legalEntityId: true },
      }),
      this.prisma.folieEventEvent.findMany({
        where: { posterUrl: url },
        orderBy: { number: "asc" },
        select: { id: true, number: true, title: true, legalEntityId: true },
      }),
    ]);
    return [
      ...themes.map(({ name, ...theme }) => ({ kind: "theme" as const, ...theme, label: name })),
      ...events.map(({ id, number, title, legalEntityId }) => ({
        kind: "event" as const,
        id,
        legalEntityId,
        label: `${number} · ${readLocalizedColumn(FOLIE_EVENT_LANGUAGES, title, "folie_event.event.title").fr}`,
      })),
    ];
  }
}
