import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";
import { PosterCarriers, type PosterCarrier } from "../domain/poster-carriers.js";

/**
 * Une requête par table et par question, sur les index de l'affiche et des
 * logos. Un événement qui montre l'image deux fois compte une fois.
 */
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
    const [themes, events, recurring] = await Promise.all([
      this.prisma.folieEventTheme.groupBy({
        by: ["posterUrl"],
        where: { posterUrl: { in: [...urls] } },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<readonly { readonly url: string; readonly uses: number }[]>`
        SELECT u."url", count(*)::int AS "uses"
          FROM unnest(${[...new Set(urls)]}::text[]) AS u("url")
          JOIN "folie_event"."event" e
            ON e."poster_url" = u."url"
            OR e."partner_logos" @> jsonb_build_array(jsonb_build_object('logoUrl', u."url"))
         GROUP BY u."url"`,
      this.prisma.$queryRaw<readonly { readonly url: string; readonly uses: number }[]>`
        SELECT u."url", count(DISTINCT r."id")::int AS "uses"
          FROM unnest(${[...new Set(urls)]}::text[]) AS u("url")
          JOIN "folie_event"."recurring_event" r
            ON r."poster_url" = u."url"
            OR EXISTS (SELECT 1 FROM "folie_event"."recurring_slot" s
                        WHERE s."recurring_event_id" = r."id" AND s."poster_url" = u."url")
         GROUP BY u."url"`,
    ]);
    for (const { url, uses } of [...events, ...recurring]) {
      total.set(url, (total.get(url) ?? 0) + uses);
    }
    for (const { posterUrl, _count } of themes) {
      if (posterUrl !== null) {
        total.set(posterUrl, (total.get(posterUrl) ?? 0) + _count._all);
      }
    }
    return total;
  }

  async showing(url: string): Promise<readonly PosterCarrier[]> {
    const [themes, events, recurring] = await Promise.all([
      this.prisma.folieEventTheme.findMany({
        where: { posterUrl: url },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: { id: true, name: true, legalEntityId: true },
      }),
      this.prisma.folieEventEvent.findMany({
        where: {
          OR: [{ posterUrl: url }, { partnerLogos: { array_contains: [{ logoUrl: url }] } }],
        },
        orderBy: { number: "asc" },
        select: { id: true, number: true, title: true, legalEntityId: true },
      }),
      this.prisma.folieEventRecurringEvent.findMany({
        where: { OR: [{ posterUrl: url }, { slots: { some: { posterUrl: url } } }] },
        orderBy: { id: "asc" },
        select: { id: true, title: true, legalEntityId: true },
      }),
    ]);
    return [
      ...themes.map(({ name, ...theme }) => ({ kind: "theme" as const, ...theme, label: name })),
      ...recurring.map(({ title, ...held }) => ({
        kind: "recurring_event" as const,
        ...held,
        label: readLocalizedColumn(
          FOLIE_EVENT_LANGUAGES,
          title,
          "folie_event.recurring_event.title",
        ).fr,
      })),
      ...events.map(({ id, number, title, legalEntityId }) => ({
        kind: "event" as const,
        id,
        legalEntityId,
        label: `${number} · ${readLocalizedColumn(FOLIE_EVENT_LANGUAGES, title, "folie_event.event.title").fr}`,
      })),
    ];
  }
}
